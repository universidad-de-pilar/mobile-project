import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Local activo del backoffice por comercio: cambiar de local no cambia de comercio.
// Se guarda un mapa tenantSlug -> storeId en una sola clave, espejo de active-tenant.
const KEY = 'mostrador.active-store';

let current: Record<string, string> = {};

const onWeb = () => Platform.OS === 'web' && typeof window !== 'undefined';

function parse(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
    const map: Record<string, string> = {};
    for (const [tenantSlug, storeId] of Object.entries(value)) {
      if (typeof storeId === 'string') map[tenantSlug] = storeId;
    }
    return map;
  } catch {
    return {};
  }
}

// En web el valor está disponible apenas carga el módulo, sin esperar al boot.
if (onWeb()) {
  try {
    current = parse(window.localStorage.getItem(KEY));
  } catch {}
}

export const getActiveStoreId = (tenantSlug: string) => current[tenantSlug] ?? null;

/** Local guardado si sigue existiendo; si no, el primero; null sin locales (F4-D-6). */
export function resolveActiveStore<T extends { store_id: string }>(
  stores: readonly T[],
  savedId: string | null,
): T | undefined {
  return stores.find((store) => store.store_id === savedId) ?? stores[0];
}

const empty = () => Object.keys(current).length === 0;

async function persist(): Promise<void> {
  try {
    if (onWeb()) {
      if (empty()) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, JSON.stringify(current));
    } else if (empty()) await SecureStore.deleteItemAsync(KEY);
    else await SecureStore.setItemAsync(KEY, JSON.stringify(current));
  } catch {}
}

/** Guarda (o quita, con `null`) el local elegido del comercio activo. */
export async function setActiveStoreId(tenantSlug: string, storeId: string | null): Promise<void> {
  if (!tenantSlug) return;
  if (storeId) {
    current = { ...current, [tenantSlug]: storeId };
  } else {
    const rest = { ...current };
    delete rest[tenantSlug];
    current = rest;
  }
  await persist();
}

export async function hydrateActiveStore(): Promise<Record<string, string>> {
  try {
    current = onWeb()
      ? parse(window.localStorage.getItem(KEY))
      : parse(await SecureStore.getItemAsync(KEY));
  } catch {
    current = {};
  }
  return current;
}

/** Limpia todas las elecciones (al cerrar sesión). */
export async function clearActiveStores(): Promise<void> {
  current = {};
  await persist();
}
