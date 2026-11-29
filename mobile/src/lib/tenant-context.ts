import type { TenantMembership } from '@/lib/api';

/** Membresía usable: el usuario y el comercio están activos. */
export const isActiveMembership = (m: TenantMembership) => m.is_active && m.tenant_active;

export const activeMemberships = (memberships: TenantMembership[]) => memberships.filter(isActiveMembership);

type TenantContextInput = {
  is_root: boolean;
  memberships: TenantMembership[];
  persisted: string | null;
};

/**
 * Comercio a activar al resolver la sesión; `null` significa que hay que elegir.
 * El root conserva el comercio de soporte guardado; el resto, solo uno al que pueda entrar.
 */
export function resolveActiveTenantSlug({ is_root, memberships, persisted }: TenantContextInput): string | null {
  if (is_root) return persisted && persisted !== 'admin' ? persisted : 'admin';
  const actives = activeMemberships(memberships);
  if (persisted && actives.some((t) => t.slug === persisted)) return persisted;
  return actives.length === 1 ? actives[0].slug : null;
}
