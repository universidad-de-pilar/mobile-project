import { PostgreAuditRepository } from 'src/audit/infraestructure/postgre-audit.repository';

// Sin base real: se verifica el contrato del SQL y el mapeo de filas.
describe('PostgreAuditRepository', () => {
  const db = { query: jest.fn() };
  const repository = new PostgreAuditRepository(db as any);

  beforeEach(() => jest.resetAllMocks());

  it('inserta la accion con la metadata serializada como jsonb', async () => {
    db.query.mockResolvedValue([]);

    await repository.record({
      actor_user_id: 'u1',
      tenant_id: 't1',
      action: 'tenant.update',
      target: 'tenant:acme',
      metadata: { changes: { name: 'Globex' } },
    });

    const [sql, params] = db.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('INSERT INTO root_audit_log');
    expect(sql).toContain('$5::jsonb');
    expect(params).toEqual(['u1', 't1', 'tenant.update', 'tenant:acme', '{"changes":{"name":"Globex"}}']);
  });

  it('usa un executor propio cuando comparte transaccion con la mutacion', async () => {
    const tx = { query: jest.fn().mockResolvedValue([]) };

    await repository.record({ actor_user_id: 'u1', tenant_id: null, action: 'user.reset_password', target: 'user:a@b.c' }, tx as any);

    expect(db.query).not.toHaveBeenCalled();
    expect(tx.query).toHaveBeenCalled();
  });

  it('sin metadata guarda un objeto vacio', async () => {
    db.query.mockResolvedValue([]);

    await repository.record({ actor_user_id: 'u1', tenant_id: null, action: 'support_session_started', target: null });

    expect((db.query.mock.calls[0] as [string, unknown[]])[1][4]).toBe('{}');
  });

  it('lista las acciones mas recientes con paginacion y total', async () => {
    const row = {
      audit_id: 'a1',
      actor_user_id: 'u1',
      actor_email: 'root@mostrador.io',
      tenant_id: 't1',
      tenant_slug: 'acme',
      action: 'tenant.suspend',
      target: 'tenant:acme',
      metadata: {},
      created_at: new Date('2026-11-29T12:00:00.000Z'),
    };
    db.query.mockImplementation(async (sql: string) => (sql.includes('count(*)') ? [{ total: 21 }] : [row]));

    const page = await repository.list({ page: 2, limit: 20 });

    expect(page.meta).toEqual({ page: 2, limit: 20, total: 21 });
    expect(page.data).toEqual([{
      audit_id: 'a1',
      actor: { user_id: 'u1', email: 'root@mostrador.io' },
      tenant: { tenant_id: 't1', slug: 'acme' },
      action: 'tenant.suspend',
      target: 'tenant:acme',
      metadata: {},
      created_at: row.created_at,
    }]);
  });

  it('pagina con offset y ordena de mas reciente a mas viejo', async () => {
    db.query.mockImplementation(async (sql: string) => (sql.includes('count(*)') ? [{ total: 0 }] : []));

    await repository.list({ page: 3, limit: 10 });

    const listCall = db.query.mock.calls.find(([sql]) => String(sql).includes('ORDER BY')) as [string, unknown[]];
    expect(listCall[1]).toEqual([null, 10, 20]);
    expect(listCall[0]).toContain('ORDER BY a.created_at DESC, a.audit_id DESC');
    expect(listCall[0]).toContain('LIMIT $2 OFFSET $3');
  });

  it('filtra por comercio cuando se pide', async () => {
    db.query.mockImplementation(async (sql: string) => (sql.includes('count(*)') ? [{ total: 0 }] : []));

    await repository.list({ page: 1, limit: 20, tenant_id: 't1' });

    for (const [, params] of db.query.mock.calls as [string, unknown[]][]) {
      expect(params[0]).toBe('t1');
    }
  });

  it('deja tenant en null cuando la accion no tiene comercio', async () => {
    db.query.mockImplementation(async (sql: string) => (
      sql.includes('count(*)') ? [{ total: 1 }] : [{
        audit_id: 'a1', actor_user_id: 'u1', actor_email: 'root@mostrador.io',
        tenant_id: null, tenant_slug: null, action: 'user.reset_password', target: 'user:a@b.c',
        metadata: null, created_at: new Date(),
      }]
    ));

    const page = await repository.list({ page: 1, limit: 20 });

    expect(page.data[0].tenant).toBeNull();
    expect(page.data[0].metadata).toEqual({});
  });
});
