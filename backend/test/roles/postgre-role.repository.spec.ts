// @nestjs/typeorm se distribuye como ESM en este entorno y no lo usa el test.
jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));

import { PostgreRoleRepository } from 'src/roles/infraestructure/postgre-role.repository';

// Sin base real: se verifica el contrato del SQL, los parametros y que ambas consultas corren en paralelo.
const build = () => {
  const manager = { query: jest.fn() };
  const permissionDb = { manager };
  const repository = new PostgreRoleRepository({} as any, permissionDb as any);
  const roleCall = () => manager.query.mock.calls.find(([sql]) => sql.includes('roles_permissions')) as [string, unknown[]];
  const directCall = () => manager.query.mock.calls.find(([sql]) => sql.includes('FROM users_permissions up')) as [string, unknown[]];

  return { repository, manager, roleCall, directCall };
};

describe('PostgreRoleRepository.getPermissionCodesByUserId', () => {
  it('une los codigos del rol con los directos sin repetir', async () => {
    const { repository, manager } = build();
    manager.query.mockImplementation(async (sql: string) =>
      sql.includes('roles_permissions')
        ? [{ code: 'orders:read' }, { code: 'orders:update' }]
        : [{ code: 'metrics:read' }, { code: 'orders:read' }],
    );

    await expect(repository.getPermissionCodesByUserId('u1', 't1')).resolves.toEqual(['orders:read', 'orders:update', 'metrics:read']);
  });

  it('los permisos del rol salen de la membresia activa del tenant, no de users_roles owner/employee', async () => {
    const { repository, manager, roleCall } = build();
    manager.query.mockResolvedValue([]);

    await repository.getPermissionCodesByUserId('u1', 't1');

    const [sql, params] = roleCall();
    expect(sql).toContain('FROM users_tenants ut');
    expect(sql).toContain('ut.user_id = $1 AND ut.tenant_id = $2::uuid AND ut.is_active = true');
    // users_roles solo aporta los permisos globales de root.
    expect(sql).toMatch(/FROM users_roles ur[\s\S]*r\.name = 'root'/);
    expect(params).toEqual(['u1', 't1']);
  });

  it('consulta los permisos directos del usuario en ese tenant', async () => {
    const { repository, manager, directCall } = build();
    manager.query.mockResolvedValue([]);

    await repository.getPermissionCodesByUserId('u1', 't1');

    const [sql, params] = directCall();
    expect(sql).toContain('JOIN permissions p ON p.permission_id = up.permission_id');
    expect(sql).toContain('up.user_id = $1 AND up.tenant_id = $2::uuid');
    expect(params).toEqual(['u1', 't1']);
  });

  it('sin tenant pasa null para que solo cuenten los permisos de root', async () => {
    const { repository, manager } = build();
    manager.query.mockResolvedValue([]);

    await repository.getPermissionCodesByUserId('u1', null);

    expect(manager.query.mock.calls.map(([, params]) => params)).toEqual([['u1', null], ['u1', null]]);
  });

  it('lanza las dos consultas en paralelo', async () => {
    const { repository, manager } = build();
    let resolveRoles: (rows: unknown) => void = () => {};
    manager.query.mockImplementation((sql: string) =>
      sql.includes('roles_permissions')
        ? new Promise((resolve) => (resolveRoles = resolve))
        : Promise.resolve([{ code: 'metrics:read' }]),
    );

    const pending = repository.getPermissionCodesByUserId('u1', 't1');
    await Promise.resolve();

    // Si esperara la consulta del rol antes de pedir los directos, esta llamada no existiria todavia.
    expect(manager.query).toHaveBeenCalledTimes(2);

    resolveRoles([{ code: 'orders:read' }]);
    await expect(pending).resolves.toEqual(['orders:read', 'metrics:read']);
  });
});
