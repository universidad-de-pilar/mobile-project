import { PostgrePlatformRepository } from 'src/platform/infraestructure/postgre-platform.repository';

// Sin base real: se verifica el contrato del SQL y el armado de la respuesta.
describe('PostgrePlatformRepository', () => {
  const db = { query: jest.fn() };
  const repository = new PostgrePlatformRepository(db as any);

  beforeEach(() => jest.resetAllMocks());

  describe('tenantSummary', () => {
    const tenant = {
      tenant_id: 't1', name: 'Acme', slug: 'acme', is_active: true,
      license_type: 'demo' as const, license_expires_at: new Date('2026-02-01T12:00:00.000Z'),
      created_at: new Date(),
    };
    const store = { store_id: 's1', name: 'Centro', slug: 'centro', address: null, phone: null, whatsapp_number: null, is_active: true, screens_count: 2 };
    const member = { user_id: 'u1', email: 'dueno@acme.com', first_name: 'Ana', last_name: 'Diaz', role: 'owner', is_active: true };

    beforeEach(() => {
      db.query.mockImplementation(async (sql: string) => {
        if (sql.includes('FROM tenants WHERE tenant_id')) return [tenant];
        if (sql.includes('LEFT JOIN screens')) return [store];
        if (sql.includes('JOIN users u ON u.user_id = ut.user_id')) return [member];
        if (sql.includes('max(created_at)')) return [{ last_order_at: new Date('2026-11-01T10:00:00.000Z') }];
        return [];
      });
    });

    it('404 cuando el comercio no existe: no consulta nada mas', async () => {
      db.query.mockImplementation(async () => []);

      await expect(repository.tenantSummary('t1')).resolves.toBeNull();
      expect(db.query).toHaveBeenCalledTimes(1);
    });

    it('arma locales con pantallas, miembros y ultimo pedido', async () => {
      const summary = await repository.tenantSummary('t1');

      expect(summary).toEqual({
        ...tenant,
        stores: [store],
        members: [member],
        last_order_at: new Date('2026-11-01T10:00:00.000Z'),
      });
    });

    it('todas las consultas filtran por el comercio pedido', async () => {
      await repository.tenantSummary('t1');

      for (const [, params] of db.query.mock.calls as [string, unknown[]][]) {
        expect(params).toEqual(['t1']);
      }
    });

    it('cuenta solo pantallas activas y no pierde locales sin pantallas', async () => {
      await repository.tenantSummary('t1');

      const [sql] = db.query.mock.calls.find(([s]) => String(s).includes('LEFT JOIN screens')) as [string];
      expect(sql).toContain('LEFT JOIN screens');
      expect(sql).toContain('sc.is_active = true');
      expect(sql).toContain('count(sc.screen_id)::int AS screens_count');
    });

    it('la consulta del resumen trae la licencia del comercio', async () => {
      await repository.tenantSummary('t1');

      const [sql] = db.query.mock.calls.find(([s]) => String(s).includes('FROM tenants WHERE tenant_id')) as [string];
      expect(sql).toContain('license_type, license_expires_at');
    });

    it('last_order_at es null sin pedidos', async () => {
      db.query.mockImplementation(async (sql: string) => {
        if (sql.includes('FROM tenants WHERE tenant_id')) return [tenant];
        if (sql.includes('max(created_at)')) return [{ last_order_at: null }];
        return [];
      });

      const summary = await repository.tenantSummary('t1');

      expect(summary?.last_order_at).toBeNull();
    });
  });

  describe('listUsers', () => {
    it('marca is_root desde users_roles y agrupa los comercios de cada usuario', async () => {
      db.query.mockImplementation(async (sql: string) => {
        if (sql.includes('AS is_root')) {
          return [
            { user_id: 'u1', email: 'root@mostrador.io', first_name: 'Root', last_name: 'Admin', is_active: true, is_root: true },
            { user_id: 'u2', email: 'dueno@acme.com', first_name: 'Ana', last_name: 'Diaz', is_active: true, is_root: false },
          ];
        }
        return [
          { user_id: 'u2', tenant_id: 't1', name: 'Acme', slug: 'acme', role: 'owner', is_active: true },
          { user_id: 'u2', tenant_id: 't2', name: 'Globex', slug: 'globex', role: 'employee', is_active: false },
        ];
      });

      const users = await repository.listUsers();

      expect(users[0]).toMatchObject({ user_id: 'u1', is_root: true, tenants: [] });
      expect(users[1].tenants).toEqual([
        { tenant_id: 't1', name: 'Acme', slug: 'acme', role: 'owner', is_active: true },
        { tenant_id: 't2', name: 'Globex', slug: 'globex', role: 'employee', is_active: false },
      ]);
    });

    it('el rol por comercio sale de users_tenants, no de users_roles', async () => {
      db.query.mockResolvedValue([]);

      await repository.listUsers();

      const [tenantsSql] = db.query.mock.calls.find(([s]) => String(s).includes('ORDER BY t.name')) as [string];
      expect(tenantsSql).toContain('FROM users_tenants ut');
      expect(tenantsSql).toContain('JOIN roles r ON r.role_id = ut.role_id');
    });
  });

  describe('metrics', () => {
    const range = { from: '2026-11-29T03:00:00.000Z', to: '2026-11-30T03:00:00.000Z' };
    const summary = {
      active_tenants: 2, suspended_tenants: 1, total_stores: 5, orders: 10, revenue: '1000.00', avg_ticket: '100.00',
    };
    const tenantRow = {
      tenant_id: 't1', name: 'Acme', slug: 'acme', is_active: true, stores: 2, orders: 10, revenue: '1000.00',
      last_order_at: new Date('2026-11-29T20:00:00.000Z'),
    };

    beforeEach(() => {
      db.query.mockImplementation(async (sql: string) => (sql.includes('active_tenants') ? [summary] : [tenantRow]));
    });

    it('pasa el rango y devuelve resumen y comercios', async () => {
      await expect(repository.metrics(range)).resolves.toEqual({ summary, tenants: [tenantRow] });
      for (const [, params] of db.query.mock.calls as [string, unknown[]][]) {
        expect(params).toEqual([range.from, range.to]);
      }
    });

    it('el resumen excluye las ordenes canceladas y cuenta comercios activos y suspendidos', async () => {
      await repository.metrics(range);

      const [sql] = db.query.mock.calls.find(([s]) => String(s).includes('active_tenants')) as [string];
      expect(sql).toContain("FILTER (WHERE status <> 'cancelada')");
      expect(sql).toContain('count(*)::int FROM tenants WHERE is_active');
      expect(sql).toContain('count(*)::int FROM tenants WHERE NOT is_active');
    });

    it('los locales se cuentan por subconsulta para no multiplicar los importes', async () => {
      await repository.metrics(range);

      const [sql] = db.query.mock.calls.find(([s]) => String(s).includes('WITH period_orders')) as [string];
      expect(sql).toContain('WITH period_orders AS');
      expect(sql).toContain('(SELECT count(*)::int FROM stores s WHERE s.tenant_id = t.tenant_id) AS stores');
      expect(sql).toContain("po.orders");
      expect(sql).not.toContain('LEFT JOIN stores');
    });

    it('los ingresos y ticket de plataforma excluyen el envio en resumen y por comercio', async () => {
      await repository.metrics(range);

      const net = 'total - COALESCE(shipping_amount, 0::numeric)';
      const [summarySql] = db.query.mock.calls.find(([s]) => String(s).includes('active_tenants')) as [string];
      const [tenantSql] = db.query.mock.calls.find(([s]) => String(s).includes('WITH period_orders')) as [string];
      expect(summarySql).toContain(`SUM(${net})`);
      expect(summarySql).toContain(`ROUND(SUM(${net}) FILTER (WHERE status <> 'cancelada')`);
      expect(summarySql).toContain('AS avg_ticket');
      expect(tenantSql).toContain(`SUM(${net})`);
    });

    it('last_order_at es historico, no del periodo consultado', async () => {
      await repository.metrics(range);

      const [sql] = db.query.mock.calls.find(([s]) => String(s).includes('WITH period_orders')) as [string];
      expect(sql).toContain('(SELECT max(o.created_at) FROM orders o WHERE o.tenant_id = t.tenant_id) AS last_order_at');
    });
  });
});
