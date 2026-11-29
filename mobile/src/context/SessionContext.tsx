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

import { Platform } from 'react-native';

import { listTenants, startSupport } from '@/lib/admin-api';
import { ApiError, configureAuth, getMe, type Me } from '@/lib/api';
import { clearToken, clearTokenFrom, loadToken, saveToken, saveTokenTo } from '@/lib/session-storage';
import { isTokenExpired } from '@/lib/session-token';
import { resolveTenantSlug } from '@/lib/tenant';

type Store = Me['stores'][number];

type SessionValue = {
  status: 'loading' | 'out' | 'in';
  me: Me | null;
  /** ponytail: first store from /me; a multi-store owner needs a store switcher here. */
  store: Store | undefined;
  /** Stores the token and loads /me; throws (and keeps the session out) if either fails. */
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Reloads /me, e.g. after renaming the store. */
  refresh: () => Promise<void>;
  /**
   * Web only (D1): abre el backoffice del comercio con el token root.
   * Sin `tenantId` lo resuelve contra /tenants.
   */
  enterSupport: (tenantSlug: string, tenantId?: string) => Promise<void>;
  /** Borra la clave del comercio actual y vuelve al panel de plataforma. */
  exitSupport: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | undefined>(undefined);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionValue['status']>('loading');
  const [me, setMe] = useState<Me | null>(null);
  // Ref: the API client reads it outside React, and a 401 must see the latest token.
  const token = useRef<string | null>(null);

  const signOut = useCallback(async () => {
    token.current = null;
    setMe(null);
    setStatus('out');
    await clearToken();
  }, []);

  const refresh = useCallback(async () => setMe(await getMe()), []);

  // El soporte cambia de comercio con recarga completa: la sesión de plataforma
  // sigue guardada bajo la clave del slug admin.
  const enterSupport = useCallback(async (tenantSlug: string, tenantId?: string) => {
    const current = token.current;
    if (!current) throw new ApiError(401, null, 'Tu sesión no está abierta.');
    if (Platform.OS !== 'web') {
      throw new ApiError(0, null, 'El modo soporte solo está disponible en la web.');
    }
    const id = tenantId ?? (await listTenants()).find((t) => t.slug === tenantSlug)?.tenant_id;
    if (!id) throw new ApiError(404, 'TENANT_NOT_FOUND', 'No encontramos el comercio.');
    await startSupport(id);
    await saveTokenTo(tenantSlug, current);
    window.location.assign(`/${tenantSlug}/admin`);
  }, []);

  const exitSupport = useCallback(async () => {
    const slug = resolveTenantSlug();
    if (slug && slug !== 'admin') await clearTokenFrom(slug);
    if (Platform.OS === 'web') window.location.assign('/admin');
  }, []);

  const signIn = useCallback(
    async (next: string) => {
      token.current = next;
      try {
        const profile = await getMe();
        await saveToken(next);
        setMe(profile);
        setStatus('in');
      } catch (error) {
        // A connection error keeps the stored token so a reload while offline does not log out.
        if (error instanceof ApiError && error.status === 0) {
          token.current = null;
          setStatus('out');
        } else await signOut();
        throw error;
      }
    },
    [signOut],
  );

  useEffect(() => {
    configureAuth({ getToken: () => token.current, onUnauthorized: () => void signOut() });
    (async () => {
      const stored = await loadToken();
      if (!stored || isTokenExpired(stored)) return signOut();
      try {
        await signIn(stored);
      } catch {
        // signIn already left the session out.
      }
    })();
    return () => configureAuth(null);
  }, [signIn, signOut]);

  const value = useMemo(
    () => ({ status, me, store: me?.stores[0], signIn, signOut, refresh, enterSupport, exitSupport }),
    [status, me, signIn, signOut, refresh, enterSupport, exitSupport],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
