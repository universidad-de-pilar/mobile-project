import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Comercio activo del backoffice. La sesión es una sola; el header X-Tenant-Slug
// de cada request autenticada sale de acá.
const KEY = 'mostrador.active-tenant';

let current: string | null = null;

const onWeb = () => Platform.OS === 'web' && typeof window !== 'undefined';

// En web el valor está disponible apenas carga el módulo, sin esperar al boot.
if (onWeb()) {
  try {
    current = window.localStorage.getItem(KEY);
  } catch {}
}

export const getActiveTenant = () => current;

export async function setActiveTenant(slug: string | null): Promise<void> {
  current = slug;
  try {
    if (onWeb()) {
      if (slug) window.localStorage.setItem(KEY, slug);
      else window.localStorage.removeItem(KEY);
    } else if (slug) await SecureStore.setItemAsync(KEY, slug);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {}
}

export async function hydrateActiveTenant(): Promise<string | null> {
  try {
    const stored = onWeb() ? window.localStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    current = stored || null;
  } catch {
    current = null;
  }
  return current;
}
