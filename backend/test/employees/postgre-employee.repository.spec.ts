import { PostgreEmployeeRepository } from 'src/employees/infraestructure/postgre-employee.repository';

const member = {
  user_id: 'u2', email: 'e@acme.com', first_name: 'Ana', last_name: 'Paz',
  role: 'employee', is_active: true, store_ids: [], permissions: ['metrics:read'],
};

// Sin base real: se verifica el contrato del SQL y los parametros de cada consulta.
describe('PostgreEmployeeRepository', () => {
  const db = { query: jest.fn() };
  const repository = new PostgreEmployeeRepository(db as any);

  beforeEach(() => jest.resetAllMocks());

  const lastCall = () => db.query.mock.calls[0] as [string, unknown[]];

  it('lista los permisos como subconsulta correlacionada por tenant, no como JOIN', async () => {
    db.query.mockResolvedValue([]);

    await repository.list('t1');

    const [sql, params] = lastCall();
    expect(params).toEqual(['t1', null]);
    expect(sql).toContain('array_agg(p.code ORDER BY p.code)');
    expect(sql).toContain('FROM users_permissions up');
    expect(sql).toContain('WHERE up.user_id = u.user_id AND up.tenant_id = ut.tenant_id');
    expect(sql).toContain('ut.tenant_id');
    expect(sql).not.toContain('LEFT JOIN users_permissions');
  });

  it('findMember filtra por usuario y tenant en la misma consulta', async () => {
    db.query.mockResolvedValue([member]);

    await expect(repository.findMember('t1', 'u2')).resolves.toEqual(member);
    expect(db.query.mock.calls[0][1]).toEqual(['t1', 'u2']);
  });

  it('habilitar metrics inserta el permiso del tenant sin duplicar filas', async () => {
    db.query.mockResolvedValueOnce([]).mockResolvedValueOnce([member]);

    await expect(repository.setMetrics('t1', 'u2', true)).resolves.toEqual(member);

    const [sql, params] = lastCall();
    expect(sql).toContain('INSERT INTO users_permissions (user_id, permission_id, tenant_id)');
    expect(sql).toContain("WHERE p.code = 'metrics:read'");
    expect(sql).toContain('ON CONFLICT DO NOTHING');
    // El orden de columnas fija el binding: user_id = $2 (el usuario) y tenant_id = $1 (el tenant).
    expect(sql).toMatch(
      /INSERT INTO users_permissions \(user_id, permission_id, tenant_id\)\s+SELECT \$2, p\.permission_id, \$1/,
    );
    expect(params).toEqual(['t1', 'u2']);
    expect(db.query).toHaveBeenCalledTimes(2);
  });

  it('revocar metrics borra solo el permiso de ese usuario en ese tenant', async () => {
    db.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ ...member, permissions: [] }]);

    await repository.setMetrics('t1', 'u2', false);

    const [sql, params] = lastCall();
    expect(sql).toContain('DELETE FROM users_permissions up');
    expect(sql).toContain('up.tenant_id = $1');
    expect(sql).toContain('up.user_id = $2');
    expect(sql).toContain("p.code = 'metrics:read'");
    expect(params).toEqual(['t1', 'u2']);
    expect(db.query).toHaveBeenCalledTimes(2);
  });
});
