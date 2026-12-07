import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { router } from 'expo-router';

import { getActiveTenant, hydrateActiveTenant, setActiveTenant } from '@/lib/active-tenant';
import { clearActiveStores, getActiveStoreId, hydrateActiveStore, resolveActiveStore, setActiveStoreId } from '@/lib/active-store';
import { listTenants, startSupport } from '@/lib/admin-api';
import { ApiError, configureAuth, getMe, getMyTenants, type Me, type TenantMembership } from '@/lib/api';
import { clearToken, loadToken, saveToken } from '@/lib/session-storage';
import { isTokenExpired } from '@/lib/session-token';
import { activeMemberships, resolveActiveTenantSlug } from '@/lib/tenant-context';

type Store = Me['stores'][number];

type SessionValue = {
  /** `pick`: hay sesión pero falta elegir comercio (sin activo o con varios). */
  status: 'loading' | 'out' | 'pick' | 'in';
  me: Me | null;
  /** Local elegido en el selector; cae al primero de `/me` si el guardado no existe. */
  store: Store | undefined;
  /** Local elegido del comercio activo (id), o null si todavía no hay ninguno. */
  activeStoreId: string | null;
  /** Hay más de un local: el TopBar muestra el selector. */
  canSwitchStore: boolean;
  /** Cambia el local del comercio activo y lo persiste por comercio. */
  selectStore: (storeId: string) => void;
  /** Comercios del usuario, incluidos los suspendidos o inactivos. */
  memberships: TenantMembership[];
  /** Solo cuando hay más de un comercio activo: habilita "Cambiar de comercio". */
  canSwitchTenant: boolean;
  /** Stores the token and resolves the active tenant; throws (and keeps the session out) if it fails. */
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Reloads /me, e.g. after renaming the store. */
  refresh: () => Promise<void>;
  /** Entra al comercio elegido y carga /me; el error queda para la pantalla. */
  pickTenant: (slug: string) => Promise<void>;
  /** Vuelve al selector: limpia el comercio activo sin cerrar la sesión. */
  switchTenant: () => Promise<void>;
  /** Root: abre el backoffice del comercio. Sin `tenantId` lo resuelve contra /me/tenants o /tenants. */
  enterSupport: (tenantSlug: string, tenantId?: string) => Promise<void>;
  /** Root: vuelve al panel de plataforma. */
  exitSupport: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | undefined>(undefined);

// Códigos que invalidan el comercio elegido: el backend lo rechaza al cargar /me.
const CONTEXT_ERROR_CODES = ['TENANT_SUSPENDED', 'NOT_A_MEMBER', 'TENANT_NOT_FOUND'];
const isContextError = (error: unknown) =>
  error instanceof ApiError && error.code !== null && CONTEXT_ERROR_CODES.includes(error.code);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionValue['status']>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [activeStoreId, setActiveStoreIdState] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  // Ref: the API client reads it outside React, and a 401 must see the latest token.
  const token = useRef<string | null>(null);

  // F4-D-6: el local sale del guardado por comercio; si ya no existe, cae al primero.
  const applyMe = useCallback((next: Me) => {
    setMe(next);
    const slug = next.tenant?.slug ?? '';
    const saved = slug ? getActiveStoreId(slug) : null;
    setActiveStoreIdState(resolveActiveStore(next.stores, saved)?.store_id ?? null);
  }, []);

  const loadMe = useCallback(async () => {
    applyMe(await getMe());
    setStatus('in');
  }, [applyMe]);

  const signOut = useCallback(async () => {
    token.current = null;
    setMe(null);
    setActiveStoreIdState(null);
    setMemberships([]);
    setStatus('out');
    await Promise.all([clearToken(), setActiveTenant(null), clearActiveStores()]);
  }, []);

  /**
   * Rutina compartida por el boot y el login: hidrata el comercio guardado,
   * pide las membresías y decide entre entrar, pedir comercio o cerrar sesión.
   */
  const resolveContext = useCallback(async () => {
    const persisted = await hydrateActiveTenant();
    await hydrateActiveStore();
    const { is_root, tenants } = await getMyTenants();
    setMemberships(tenants);
    // El root sin comercio entra como 'admin'; con uno guardado, retoma el soporte.
    const slug = resolveActiveTenantSlug({ is_root, memberships: tenants, persisted });
    await setActiveTenant(slug);

    if (is_root) {
      try {
        await loadMe();
      } catch (error) {
        // Soporte sobre un comercio que ya no sirve: vuelve al panel de plataforma.
        if (slug === 'admin' || !isContextError(error)) throw error;
        await setActiveTenant('admin');
        await loadMe();
      }
      return;
    }

    if (!slug) {
      setMe(null);
      setStatus('pick');
      return;
    }
    try {
      await loadMe();
    } catch (error) {
      // El comercio guardado quedó suspendido o sin membresía: se elige de nuevo, sin loop.
      if (!isContextError(error)) throw error;
      await setActiveTenant(null);
      setMe(null);
      setStatus('pick');
    }
  }, [loadMe]);

  const signIn = useCallback(
    async (next: string) => {
      token.current = next;
      try {
        await saveToken(next);
        await resolveContext();
      } catch (error) {
        // A connection error keeps the stored token so a reload while offline does not log out.
        if (error instanceof ApiError && error.status === 0) {
          token.current = null;
          setStatus('out');
        } else await signOut();
        throw error;
      }
    },
    [resolveContext, signOut],
  );

  const pickTenant = useCallback(
    async (slug: string) => {
      await setActiveTenant(slug);
      await loadMe();
    },
    [loadMe],
  );

  const switchTenant = useCallback(async () => {
    await setActiveTenant(null);
    setMe(null);
    setActiveStoreIdState(null);
    setStatus('pick');
  }, []);

  const enterSupport = useCallback(
    async (tenantSlug: string, tenantId?: string) => {
      if (!token.current) throw new ApiError(401, null, 'Tu sesión no está abierta.');
      const id =
        tenantId ??
        memberships.find((t) => t.slug === tenantSlug)?.tenant_id ??
        (await listTenants()).find((t) => t.slug === tenantSlug)?.tenant_id;
      if (!id) throw new ApiError(404, 'TENANT_NOT_FOUND', 'No encontramos el comercio.');
      // Queda auditado antes de cambiar el comercio activo.
      await startSupport(id);
      const previous = getActiveTenant();
      await setActiveTenant(tenantSlug);
      try {
        await loadMe();
      } catch (error) {
        // Un 401 ya cerró la sesión y limpió el comercio: no hay nada que restaurar.
        if (token.current) {
          await setActiveTenant(previous);
          // Recarga el contexto anterior solo ante un error de contexto, sin tapar el original.
          if (isContextError(error)) await loadMe().catch(() => {});
        }
        throw error;
      }
      router.replace('/admin');
    },
    [loadMe, memberships],
  );

  const exitSupport = useCallback(async () => {
    const previous = getActiveTenant();
    await setActiveTenant('admin');
    try {
      await loadMe();
    } catch {
      // Sin conexión se queda en soporte; el banner sigue disponible para reintentar.
      if (token.current) await setActiveTenant(previous);
      return;
    }
    router.replace('/admin');
  }, [loadMe]);

  // Recarga `/me` conservando el local elegido (applyMe lo resuelve desde el guardado).
  const refresh = useCallback(async () => applyMe(await getMe()), [applyMe]);

  const selectStore = useCallback(
    (storeId: string) => {
      if (!me?.stores.some((store) => store.store_id === storeId)) return;
      setActiveStoreIdState(storeId);
      void setActiveStoreId(me.tenant?.slug ?? '', storeId);
    },
    [me],
  );

  useEffect(() => {
    configureAuth({ getToken: () => token.current, onUnauthorized: () => void signOut() });
    (async () => {
      const stored = await loadToken();
      if (!stored || isTokenExpired(stored)) return signOut();
      token.current = stored;
      try {
        await resolveContext();
      } catch {
        // Error de red: la sesión queda cerrada y el token guardado se reintenta al recargar.
        token.current = null;
        setMe(null);
        setStatus('out');
      }
    })();
    return () => configureAuth(null);
  }, [resolveContext, signOut]);

  const switchable = activeMemberships(memberships).length > 1;
  const store = useMemo(() => resolveActiveStore(me?.stores ?? [], activeStoreId), [me, activeStoreId]);

  const value = useMemo(
    () => ({
      status,
      me,
      store,
      activeStoreId,
      canSwitchStore: Boolean(me && me.stores.length > 1),
      selectStore,
      memberships,
      canSwitchTenant: Boolean(me && !me.is_root && switchable),
      signIn,
      signOut,
      refresh,
      pickTenant,
      switchTenant,
      enterSupport,
      exitSupport,
    }),
    [
      status,
      me,
      store,
      activeStoreId,
      selectStore,
      memberships,
      switchable,
      signIn,
      signOut,
      refresh,
      pickTenant,
      switchTenant,
      enterSupport,
      exitSupport,
    ],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
