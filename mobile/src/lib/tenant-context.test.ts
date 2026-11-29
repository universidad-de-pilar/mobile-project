import type { TenantMembership } from '@/lib/api';
import { activeMemberships, isActiveMembership, resolveActiveTenantSlug } from './tenant-context';

const member = (overrides: Partial<TenantMembership> = {}): TenantMembership => ({
  tenant_id: 't1',
  name: 'Local 1',
  slug: 'local1',
  role: 'owner',
  is_active: true,
  tenant_active: true,
  ...overrides,
});

const resolve = (input: { is_root: boolean; memberships: TenantMembership[]; persisted: string | null }) =>
  resolveActiveTenantSlug(input);

describe('isActiveMembership / activeMemberships', () => {
  it('solo cuenta membresías con usuario y comercio activos', () => {
    const list = [member(), member({ slug: 'local2', tenant_active: false }), member({ slug: 'local3', is_active: false })];
    expect(list.filter(isActiveMembership).map((m) => m.slug)).toEqual(['local1']);
    expect(activeMemberships(list).map((m) => m.slug)).toEqual(['local1']);
  });
});

describe('resolveActiveTenantSlug', () => {
  it('root sin comercio guardado entra como admin', () => {
    expect(resolve({ is_root: true, memberships: [], persisted: null })).toBe('admin');
    expect(resolve({ is_root: true, memberships: [], persisted: 'admin' })).toBe('admin');
  });

  it('root retoma el comercio de soporte guardado', () => {
    expect(resolve({ is_root: true, memberships: [], persisted: 'local1' })).toBe('local1');
  });

  it('no root con un único comercio activo lo abre solo', () => {
    expect(resolve({ is_root: false, memberships: [member()], persisted: null })).toBe('local1');
  });

  it('no root con varios comercios activos y sin guardado pide elegir', () => {
    const memberships = [member(), member({ tenant_id: 't2', slug: 'local2' })];
    expect(resolve({ is_root: false, memberships, persisted: null })).toBeNull();
  });

  it('no root sin comercios activos pide elegir aunque haya guardado', () => {
    const memberships = [member({ tenant_active: false })];
    expect(resolve({ is_root: false, memberships, persisted: 'local1' })).toBeNull();
  });

  it('no root conserva el comercio guardado si sigue activo', () => {
    const memberships = [member(), member({ tenant_id: 't2', slug: 'local2' })];
    expect(resolve({ is_root: false, memberships, persisted: 'local2' })).toBe('local2');
  });

  it('descarta un comercio guardado suspendido o inactivo', () => {
    const suspended = [member({ tenant_active: false }), member({ tenant_id: 't2', slug: 'local2' })];
    expect(resolve({ is_root: false, memberships: suspended, persisted: 'local1' })).toBe('local2');
    const inactive = [member({ is_active: false }), member({ tenant_id: 't2', slug: 'local2' })];
    expect(resolve({ is_root: false, memberships: inactive, persisted: 'local1' })).toBe('local2');
  });
});
