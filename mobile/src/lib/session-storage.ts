import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { resolveTenantSlug } from '@/lib/tenant';

// Una sesión por tenant: la misma máquina puede abrir varios backoffices.
const key = () => `mostrador.token.${resolveTenantSlug() ?? '-'}`;

export async function loadToken(): Promise<string | null> {
  try {
    return Platform.OS === 'web' ? window.localStorage.getItem(key()) : await SecureStore.getItemAsync(key());
  } catch {
    return null;
  }
}

export async function saveToken(token: string): Promise<void> {
  try {
    if (Platform.OS === 'web') window.localStorage.setItem(key(), token);
    else await SecureStore.setItemAsync(key(), token);
  } catch {}
}

export async function clearToken(): Promise<void> {
  try {
    if (Platform.OS === 'web') window.localStorage.removeItem(key());
    else await SecureStore.deleteItemAsync(key());
  } catch {}
}
