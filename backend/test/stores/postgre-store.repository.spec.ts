import { ConflictException } from '@nestjs/common';
import { PostgreStoreRepository } from 'src/stores/infraestructure/postgre-store.repository';
jest.mock('@nestjs/typeorm', () => ({ InjectDataSource: () => () => undefined }));

// Sin base real: se verifica el contrato del SQL y la atomicidad store + store_hours.
describe('PostgreStoreRepository', () => {
  const manager = { query: jest.fn() };
  const dataSource = { query: jest.fn(), transaction: jest.fn((work: any) => work(manager)) };
  const repository = new PostgreStoreRepository(dataSource as any);
  const storeRow = {
    store_id: 's1', name: 'Palermo', slug: 'palermo', address: null, phone: null, whatsapp_number: null,
    timezone: 'America/Argentina/Buenos_Aires', dine_in_enabled: true, pickup_enabled: false, delivery_enabled: false,
    shipping_amount: null, is_active: true, created_at: new Date(),
  };

  beforeEach(() => jest.clearAllMocks());

  it('list lee modo, envio y horarios agrupados por local', async () => {
    dataSource.query
      .mockResolvedValueOnce([storeRow, { ...storeRow, store_id: 's2', slug: 'centro', opening_hours: [] }])
      .mockResolvedValueOnce([
        { store_id: 's1', days: 1, start: '08:00:00', end: '24:00:00' },
        { store_id: 's1', days: 2, start: '00:00:00', end: '02:00:00' },
      ]);

    const stores = await repository.list('t1');

    const [sql, params] = dataSource.query.mock.calls[0];
    expect(sql).toContain('dine_in_enabled');
    expect(sql).toContain('shipping_amount');
    expect(params).toEqual(['t1']);
    expect(stores[0].opening_hours).toEqual([
      { days: 1, start: '08:00', end: '24:00' },
      { days: 2, start: '00:00', end: '02:00' },
    ]);
    expect(stores[1].opening_hours).toEqual([]);
  });

  it('findById devuelve el local con sus horarios ordenados', async () => {
    dataSource.query
      .mockResolvedValueOnce([storeRow])
      .mockResolvedValueOnce([{ days: 64, start: '10:00:00', end: '14:00:00' }]);

    const store = await repository.findById('t1', 's1');

    expect(store).toMatchObject({
      store_id: 's1', delivery_enabled: false, opening_hours: [{ days: 64, start: '10:00', end: '14:00' }],
    });
  });

  it('update bloquea la fila primero y reemplaza store_hours en la misma transaccion', async () => {
    manager.query
      .mockResolvedValueOnce([storeRow])
      .mockResolvedValueOnce([[{ ...storeRow, delivery_enabled: true, shipping_amount: '500.00' }], 1])
      .mockResolvedValueOnce([[], 0])
      .mockResolvedValueOnce([[], 0])
      .mockResolvedValueOnce([{ days: 31, start: '08:00:00', end: '20:00:00' }]);

    const updated = await repository.update('t1', 's1', {
      delivery_enabled: true, shipping_amount: '500.00',
      opening_hours: [{ days: 31, start: '08:00', end: '20:00' }],
    });

    expect(dataSource.transaction).toHaveBeenCalled();
    const [lockSql, lockParams] = manager.query.mock.calls[0];
    expect(lockSql).toContain('SELECT');
    expect(lockSql).toContain('FOR UPDATE');
    expect(lockParams).toEqual(['t1', 's1']);
    const [updateSql, updateParams] = manager.query.mock.calls[1];
    expect(updateSql).toContain('delivery_enabled = $3');
    expect(updateSql).toContain('shipping_amount = $4');
    expect(updateParams).toEqual(['t1', 's1', true, '500.00']);
    const [deleteSql, deleteParams] = manager.query.mock.calls[2];
    expect(deleteSql).toContain('DELETE FROM store_hours');
    expect(deleteParams).toEqual(['t1', 's1']);
    const [insertSql, insertParams] = manager.query.mock.calls[3];
    expect(insertSql).toContain('INSERT INTO store_hours');
    expect(insertParams).toEqual(['s1', 't1', [31], ['08:00'], ['20:00']]);
    expect(updated).toMatchObject({
      delivery_enabled: true, shipping_amount: '500.00', opening_hours: [{ days: 31, start: '08:00', end: '20:00' }],
    });
  });

  it('update con opening_hours [] bloquea la fila, solo borra los horarios y conserva el local', async () => {
    manager.query
      .mockResolvedValueOnce([storeRow])
      .mockResolvedValueOnce([[], 0])
      .mockResolvedValueOnce([]);

    const updated = await repository.update('t1', 's1', { opening_hours: [] });

    expect(manager.query.mock.calls[0][0]).toContain('FOR UPDATE');
    expect(manager.query.mock.calls[1][0]).toContain('DELETE FROM store_hours');
    expect(manager.query).toHaveBeenCalledTimes(3);
    expect(updated?.opening_hours).toEqual([]);
  });

  it('update evalua los modos resultantes sobre la fila bloqueada y falla con 409 antes de escribir', async () => {
    manager.query.mockResolvedValueOnce([storeRow]);

    const error: any = await repository.update('t1', 's1', { dine_in_enabled: false }).catch((e) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ statusCode: 409, code: 'AT_LEAST_ONE_DELIVERY_MODE' });
    expect(manager.query).toHaveBeenCalledTimes(1);
  });

  it('update permite apagar En el local si el patch habilita Retiro sobre la fila bloqueada', async () => {
    manager.query
      .mockResolvedValueOnce([storeRow])
      .mockResolvedValueOnce([[{ ...storeRow, dine_in_enabled: false, pickup_enabled: true }], 1])
      .mockResolvedValueOnce([]);

    const updated = await repository.update('t1', 's1', { dine_in_enabled: false, pickup_enabled: true });

    expect(updated).toMatchObject({ dine_in_enabled: false, pickup_enabled: true });
    expect(manager.query.mock.calls[1][0]).toContain('UPDATE stores SET');
  });

  it('update devuelve null si el local no existe y no toca store_hours', async () => {
    manager.query.mockResolvedValueOnce([]);

    await expect(repository.update('t1', 's9', {
      opening_hours: [{ days: 1, start: '08:00', end: '09:00' }],
    })).resolves.toBeNull();
    expect(manager.query).toHaveBeenCalledTimes(1);
    const [lockSql, lockParams] = manager.query.mock.calls[0];
    expect(lockSql).toContain('tenant_id = $1 AND store_id = $2');
    expect(lockSql).toContain('FOR UPDATE');
    expect(lockParams).toEqual(['t1', 's9']);
  });
});
