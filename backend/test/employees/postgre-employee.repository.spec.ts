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

  describe('roles', () => {
    const tx = { query: jest.fn() };
    const sqls = () => tx.query.mock.calls.map(([sql]) => sql as string);

    beforeEach(() => {
      tx.query.mockImplementation(async (sql: string) => {
        if (sql.startsWith('SELECT role_id FROM roles')) return [{ role_id: 'r-owner' }];
        if (sql.includes('bool_or(is_active)')) return [{ is_active: false }];
        return [];
      });
    });

    it('create con role owner vincula users_tenants owner, users_roles sin duplicar y no asigna locales', async () => {
      const transaction = jest.fn((work: (tx: unknown) => Promise<unknown>) => work(tx));
      const local = new PostgreEmployeeRepository({ query: db.query, transaction } as any);
      tx.query.mockImplementation(async (sql: string) => {
        if (sql.startsWith('INSERT INTO users (')) return [{ user_id: 'u9' }];
        if (sql.startsWith('SELECT role_id FROM roles')) return [{ role_id: 'r-owner' }];
        return [];
      });
      db.query.mockResolvedValue([{ ...member, role: 'owner' }]);

      await local.create('t1', { email: 'o@acme.com', password_hash: 'h', first_name: 'Ana', last_name: 'Paz', role: 'owner', store_ids: [] });

      const membership = tx.query.mock.calls.find(([sql]) => sql.startsWith('INSERT INTO users_tenants'))!;
      expect(membership[1]).toEqual(['u9', 't1', 'owner']);
      expect(tx.query).toHaveBeenCalledWith('INSERT INTO users_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', ['u9', 'r-owner']);
      expect(sqls().some((sql) => sql.includes('users_stores'))).toBe(false);
    });

    it('el lock de owners es un advisory lock de transaccion por tenant', async () => {
      await repository.lockTenantOwners('t1', tx);
      expect(tx.query).toHaveBeenCalledWith("SELECT pg_advisory_xact_lock(hashtext('mostrador.tenant-owners:' || $1::text))", ['t1']);
    });

    it('cuenta los owners activos del tenant excluyendo al usuario', async () => {
      tx.query.mockResolvedValue([{ count: 2 }]);
      await expect(repository.countActiveOwners('t1', 'u2', tx)).resolves.toBe(2);
      const [sql, params] = tx.query.mock.calls[0];
      expect(sql).toContain("r.name = 'owner' AND ut.is_active = true AND ut.user_id <> $2");
      expect(params).toEqual(['t1', 'u2']);
    });

    it('setRole reemplaza la membresia conservando is_active y reemplaza locales al pasar a employee', async () => {
      await repository.setRole('t1', 'u2', 'employee', ['s1'], tx);

      expect(tx.query).toHaveBeenCalledWith('DELETE FROM users_tenants WHERE tenant_id = $1 AND user_id = $2', ['t1', 'u2']);
      const insert = tx.query.mock.calls.find(([sql]) => sql.startsWith('INSERT INTO users_tenants'))!;
      expect(insert[1]).toEqual(['u2', 't1', 'employee', false]);
      expect(sqls().some((sql) => sql.includes('UPDATE users_stores SET is_active = false'))).toBe(true);
      expect(sqls().some((sql) => sql.includes('INSERT INTO users_stores'))).toBe(true);
    });

    it('setRole a owner no toca los locales', async () => {
      await repository.setRole('t1', 'u2', 'owner', null, tx);
      expect(sqls().some((sql) => sql.includes('users_stores'))).toBe(false);
      expect(tx.query).toHaveBeenCalledWith('INSERT INTO users_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', ['u2', 'r-owner']);
    });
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
