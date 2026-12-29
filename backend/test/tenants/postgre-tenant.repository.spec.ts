import { PostgreTenantRepository } from 'src/tenants/infraestructure/postgre-tenant.repository';
jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));

// Sin base real: se verifica el contrato del SQL.
describe('PostgreTenantRepository licencias', () => {
  const row = {
    tenant_id: 't1', name: 'Acme', slug: 'acme', is_active: true,
    license_type: null, license_expires_at: null, created_at: new Date(),
  };
  const tx = { query: jest.fn() };
  const db = { manager: { query: jest.fn() } };
  const repository = new PostgreTenantRepository(db as any);

  beforeEach(() => jest.clearAllMocks());

  it('findByIdForUpdate bloquea la fila e incluye los campos de licencia', async () => {
    tx.query.mockResolvedValue([row]);

    await expect(repository.findByIdForUpdate('t1', tx)).resolves.toEqual(row);

    const [sql, params] = tx.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('license_type, license_expires_at');
    expect(sql).toContain('FROM tenants WHERE tenant_id = $1 FOR UPDATE');
    expect(params).toEqual(['t1']);
    expect(db.manager.query).not.toHaveBeenCalled();
  });

  it('findByIdForUpdate devuelve null si no hay fila', async () => {
    tx.query.mockResolvedValue([]);

    await expect(repository.findByIdForUpdate('t9', tx)).resolves.toBeNull();
  });

  it('updateLicense actualiza tipo y vencimiento con el ejecutor de la transaccion', async () => {
    const updated = { ...row, license_type: 'demo', license_expires_at: new Date('2026-01-24T12:00:00.000Z') };
    tx.query.mockResolvedValue([[updated], 1]);

    const expires = new Date('2026-01-24T12:00:00.000Z');
    await expect(
      repository.updateLicense('t1', { license_type: 'demo', license_expires_at: expires }, tx),
    ).resolves.toEqual(updated);

    const [sql, params] = tx.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('UPDATE tenants SET license_type = $2, license_expires_at = $3 WHERE tenant_id = $1');
    expect(sql).toContain('RETURNING tenant_id, name, slug, is_active, license_type, license_expires_at, created_at');
    expect(params).toEqual(['t1', 'demo', expires]);
  });

  it('updateLicense devuelve null si no actualizo ninguna fila', async () => {
    tx.query.mockResolvedValue([[], 0]);

    await expect(
      repository.updateLicense('t9', { license_type: null, license_expires_at: null }, tx),
    ).resolves.toBeNull();
  });

  it('list y findById leen los campos de licencia', async () => {
    db.manager.query.mockResolvedValue([row]);

    await repository.list();
    await repository.findById('t1');

    for (const [sql] of db.manager.query.mock.calls as [string][]) {
      expect(sql).toContain('license_type, license_expires_at');
    }
  });

  it('findActiveStoreBySlug lee modos, envio y horarios del local', async () => {
    db.manager.query
      .mockResolvedValueOnce([{
        store_id: 's1', name: 'Palermo', slug: 'palermo', timezone: 'America/Argentina/Buenos_Aires',
        dine_in_enabled: true, pickup_enabled: false, delivery_enabled: true, shipping_amount: '500.00',
      }])
      .mockResolvedValueOnce([{ days: 1, start: '08:00:00', end: '24:00:00' }]);

    const store = await repository.findActiveStoreBySlug('t1', 'palermo');

    const [storeSql, storeParams] = db.manager.query.mock.calls[0];
    expect(storeSql).toContain('delivery_enabled');
    expect(storeSql).toContain('shipping_amount');
    expect(storeParams).toEqual(['t1', 'palermo']);
    expect(db.manager.query.mock.calls[1][0]).toContain('FROM store_hours');
    expect(store).toMatchObject({
      delivery_enabled: true, shipping_amount: '500.00',
      opening_hours: [{ days: 1, start: '08:00', end: '24:00' }],
    });
  });

  it('update del PATCH solo permite name e is_active, nunca la licencia', async () => {
    db.manager.query.mockResolvedValue([[row], 1]);

    await repository.update('t1', { name: 'Globex', is_active: false } as any);

    const [sql, params] = db.manager.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toBe(
      'UPDATE tenants SET name = $2, is_active = $3 WHERE tenant_id = $1 RETURNING tenant_id, name, slug, is_active, license_type, license_expires_at, created_at',
    );
    expect(params).toEqual(['t1', 'Globex', false]);
  });
});
