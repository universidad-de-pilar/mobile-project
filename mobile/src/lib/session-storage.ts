import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { resolveTenantSlug } from '@/lib/tenant';

// Una sesión por tenant: la misma máquina puede abrir varios backoffices.
const keyFor = (slug: string) => `mostrador.token.${slug}`;

/** Token de un comercio puntual, para el modo soporte (D1). */
export async function saveTokenTo(slug: string, token: string): Promise<void> {
  try {
    if (Platform.OS === 'web') window.localStorage.setItem(keyFor(slug), token);
    else await SecureStore.setItemAsync(keyFor(slug), token);
  } catch {}
}

export async function clearTokenFrom(slug: string): Promise<void> {
  try {
    if (Platform.OS === 'web') window.localStorage.removeItem(keyFor(slug));
    else await SecureStore.deleteItemAsync(keyFor(slug));
  } catch {}
}

export async function loadToken(): Promise<string | null> {
  try {
    const key = keyFor(resolveTenantSlug() ?? '-');
    return Platform.OS === 'web' ? window.localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export const saveToken = (token: string) => saveTokenTo(resolveTenantSlug() ?? '-', token);

export const clearToken = () => clearTokenFrom(resolveTenantSlug() ?? '-');
