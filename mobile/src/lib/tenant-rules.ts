import { ApiError } from '@/lib/api';
import { nameError as personNameError, passwordError } from '@/lib/employee-rules';
import { RESERVED_TENANT_SLUGS, TENANT_SLUG_PATTERN } from '@/lib/tenant';

// Misma regla de slug que la ruta: si la URL no puede resolverlo, tampoco se crea.

/** `create`: se crea la cuenta del dueño junto con el comercio; `existing`: se vincula una cuenta ya registrada. */
export type OwnerMode = 'create' | 'existing';
export type NewTenantForm = {
  name: string;
  slug: string;
  ownerMode: OwnerMode;
  ownerEmail: string;
  ownerFirstName: string;
  ownerLastName: string;
  ownerPassword: string;
  storeName: string;
  storeSlug: string;
};
export type NewTenantInput = {
  name: string;
  slug: string;
  owner_email: string;
  owner?: { first_name: string; last_name: string; password: string };
  store: { name: string; slug: string };
};
export type NewTenantField = Exclude<keyof NewTenantForm, 'ownerMode'>;

export const isTenantSuspended = (error: unknown) =>
  error instanceof ApiError && error.status === 503 && error.code === 'TENANT_SUSPENDED';

const slugError = (slug: string) =>
  !TENANT_SLUG_PATTERN.test(slug) || RESERVED_TENANT_SLUGS.includes(slug)
    ? 'Usá de 3 a 30 letras minúsculas, números o guiones (sin guion al inicio ni al final).'
    : undefined;

export function validateNewTenant(form: NewTenantForm): { input?: NewTenantInput; errors?: Partial<Record<NewTenantField, string>> } {
  const v = {
    name: form.name.trim(),
    slug: form.slug.trim(),
    ownerEmail: form.ownerEmail.trim(),
    ownerFirstName: form.ownerFirstName.trim(),
    ownerLastName: form.ownerLastName.trim(),
    storeName: form.storeName.trim(),
    storeSlug: form.storeSlug.trim(),
  };
  const creating = form.ownerMode === 'create';
  const nameError = (n: string) => (!n ? 'Ingresá el nombre.' : n.length > 150 ? 'Admite hasta 150 caracteres.' : undefined);
  const errors: Partial<Record<NewTenantField, string>> = {
    name: nameError(v.name),
    slug: slugError(v.slug),
    ownerEmail: /^\S+@\S+\.\S+$/.test(v.ownerEmail) ? undefined : 'Ingresá un email válido.',
    ownerFirstName: creating ? personNameError(v.ownerFirstName) : undefined,
    ownerLastName: creating ? personNameError(v.ownerLastName) : undefined,
    ownerPassword: creating ? passwordError(form.ownerPassword) : undefined,
    storeName: nameError(v.storeName),
    storeSlug: slugError(v.storeSlug),
  };
  const found = Object.fromEntries(Object.entries(errors).filter(([, m]) => m));
  if (Object.keys(found).length) return { errors: found };
  return {
    input: {
      name: v.name,
      slug: v.slug,
      owner_email: v.ownerEmail,
      ...(creating ? { owner: { first_name: v.ownerFirstName, last_name: v.ownerLastName, password: form.ownerPassword } } : {}),
      store: { name: v.storeName, slug: v.storeSlug },
    },
  };
}

export function tenantErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'SLUG_TAKEN') return 'Ese slug ya está en uso.';
    if (error.code === 'INVALID_SLUG') return 'El slug es inválido o está reservado.';
    if (error.code === 'USER_NOT_FOUND') return 'No hay una cuenta con ese email. Elegí "Crear cuenta del dueño".';
    if (error.code === 'EMAIL_TAKEN') return 'Ese email ya está registrado. Elegí "El dueño ya tiene cuenta" para vincularlo.';
    if (error.status === 403) return 'Solo el administrador de la plataforma puede hacer esto.';
    if (error.status === 0) return 'No se pudo conectar con el servidor.';
  }
  return 'No se pudo completar la operación.';
}
