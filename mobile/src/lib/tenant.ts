import type { Href } from 'expo-router';
import { Platform } from 'react-native';

// Formato de slug compartido con la validación de alta de comercios.
export const TENANT_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

// Segmentos que no pueden ser tenant porque chocan con rutas o assets.
export const RESERVED_TENANT_SLUGS = ['www', 'api', 'app', 'admin', 'screen', 'assets', 'inspector', 'manifest', 'public', 'expo-dev-plugins'];

/** Primer segmento de la ruta: el tenant. `/admin` es el panel de plataforma. */
export function tenantFromPath(pathname: string): string | null {
  const segment = pathname.split('/').filter(Boolean)[0];
  if (!segment) return null;
  // La ruta distingue mayúsculas, pero el slug es lowercase (como lo era el host),
  // así que se normaliza: `/Demo/admin` y `/Admin` resuelven igual que por subdominio.
  const slug = segment.toLowerCase();
  if (slug === 'admin') return 'admin';
  return TENANT_SLUG_PATTERN.test(slug) && !RESERVED_TENANT_SLUGS.includes(slug) ? slug : null;
}

/** En web el tenant vive en la ruta; en nativo no hay ruta pública, así que no hay slug. */
export function resolveTenantSlug(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  return tenantFromPath(window.location.pathname);
}

/** El backoffice es uno solo: el comercio activo viaja en X-Tenant-Slug, no en la URL. */
export function adminHref(path: string): Href {
  return `/admin${path}` as Href;
}
