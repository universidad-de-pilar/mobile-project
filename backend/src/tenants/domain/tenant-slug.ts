export const SLUG_FORMAT = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;
// Reservados: rutas propias de la app y rutas reservadas de Expo.
const RESERVED_SLUGS = [
  'www',
  'api',
  'app',
  'admin',
  'screen',
  'assets',
  'inspector',
  'manifest',
  'public',
  'expo-dev-plugins',
];
export const ADMIN_SLUG = 'admin';

export function isValidSlug(slug: string): boolean {
  return SLUG_FORMAT.test(slug) && !RESERVED_SLUGS.includes(slug);
}
