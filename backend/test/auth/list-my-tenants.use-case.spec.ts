import { ListMyTenantsUseCase } from 'src/auth/application/list-my-tenants.use-case';

describe('ListMyTenantsUseCase', () => {
  const tenantRepository = { listMemberships: jest.fn() };
  const roleRepository = { isRoot: jest.fn() };
  const build = () => new ListMyTenantsUseCase(tenantRepository as any, roleRepository as any);

  const membership = (over: object = {}) => ({
    tenant_id: 't1', name: 'Local Uno', slug: 'local1', role: 'owner', is_active: true, tenant_active: true, ...over,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    roleRepository.isRoot.mockResolvedValue(false);
  });

  it('devuelve una entrada por tenant con el formato del contrato', async () => {
    tenantRepository.listMemberships.mockResolvedValue([
      membership(),
      membership({ tenant_id: 't2', name: 'Local Dos', slug: 'local2', role: 'employee', tenant_active: false }),
    ]);

    const result = await build().execute('u1');

    expect(tenantRepository.listMemberships).toHaveBeenCalledWith('u1');
    expect(result).toEqual({
      is_root: false,
      tenants: [
        { tenant_id: 't1', name: 'Local Uno', slug: 'local1', role: 'owner', is_active: true, tenant_active: true },
        { tenant_id: 't2', name: 'Local Dos', slug: 'local2', role: 'employee', is_active: true, tenant_active: false },
      ],
    });
  });

  it('marca is_root cuando el usuario administra la plataforma', async () => {
    roleRepository.isRoot.mockResolvedValue(true);
    tenantRepository.listMemberships.mockResolvedValue([membership()]);

    await expect(build().execute('root')).resolves.toMatchObject({ is_root: true });
  });

  it('una lista vacia es una respuesta valida', async () => {
    tenantRepository.listMemberships.mockResolvedValue([]);

    await expect(build().execute('u1')).resolves.toEqual({ is_root: false, tenants: [] });
  });
});
