// @nestjs/typeorm se distribuye como ESM en este entorno y no lo usa el test.
jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));

import { PostgreRoleRepository } from 'src/roles/infraestructure/postgre-role.repository';

// Sin base real: se verifica que el permiso directo se consulta y que ambas consultas corren en paralelo.
const build = () => {
  const getRawMany = jest.fn();
  const queryBuilder: any = {};
  for (const name of ['select', 'distinct', 'innerJoin', 'where']) queryBuilder[name] = jest.fn(() => queryBuilder);
  queryBuilder.getRawMany = getRawMany;

  const directQuery = { query: jest.fn() };
  const permissionDb = { createQueryBuilder: jest.fn(() => queryBuilder), manager: directQuery };
  const repository = new PostgreRoleRepository({} as any, permissionDb as any);

  return { repository, directQuery, getRawMany };
};

describe('PostgreRoleRepository.getPermissionCodesByUserId', () => {
  it('une los codigos del rol con los directos sin repetir', async () => {
    const { repository, directQuery, getRawMany } = build();
    getRawMany.mockResolvedValue([{ code: 'orders:read' }, { code: 'orders:update' }]);
    directQuery.query.mockResolvedValue([{ code: 'metrics:read' }, { code: 'orders:read' }]);

    await expect(repository.getPermissionCodesByUserId('u1')).resolves.toEqual(['orders:read', 'orders:update', 'metrics:read']);
  });

  it('consulta los permisos directos por usuario', async () => {
    const { repository, directQuery, getRawMany } = build();
    getRawMany.mockResolvedValue([]);
    directQuery.query.mockResolvedValue([]);

    await repository.getPermissionCodesByUserId('u1');

    const [sql, params] = directQuery.query.mock.calls[0];
    expect(sql).toContain('FROM users_permissions up');
    expect(sql).toContain('JOIN permissions p ON p.permission_id = up.permission_id');
    expect(sql).toContain('up.user_id = $1');
    expect(params).toEqual(['u1']);
  });

  it('lanza las dos consultas en paralelo', async () => {
    const { repository, directQuery, getRawMany } = build();
    let resolveRoles: (rows: unknown) => void = () => {};
    getRawMany.mockReturnValue(new Promise((resolve) => (resolveRoles = resolve)));
    directQuery.query.mockResolvedValue([{ code: 'metrics:read' }]);

    const pending = repository.getPermissionCodesByUserId('u1');
    await Promise.resolve();

    // Si esperara la consulta del rol antes de pedir los directos, esta llamada no existiria todavia.
    expect(directQuery.query).toHaveBeenCalledTimes(1);

    resolveRoles([{ code: 'orders:read' }]);
    await expect(pending).resolves.toEqual(['orders:read', 'metrics:read']);
  });
});
