import { PostgreOrderRepository } from 'src/orders/infraestructure/postgre-order.repository';
jest.mock('@nestjs/typeorm', () => ({ InjectDataSource: () => () => undefined }));

// Sin base real: se verifica el contrato del SQL y de sus parametros.
describe('PostgreOrderRepository', () => {
  const manager = { query: jest.fn() };
  const dataSource = { query: jest.fn(), transaction: jest.fn((work: any) => work(manager)) };
  const repository = new PostgreOrderRepository(dataSource as any);

  beforeEach(() => jest.clearAllMocks());

  describe('findStoreById', () => {
    it('debe filtrar por tenant, local y local activo', async () => {
      const store = { store_id: 's1', name: 'Palermo', slug: 'palermo', whatsapp_number: null };
      dataSource.query.mockResolvedValue([store]);

      await expect(repository.findStoreById('t1', 's1')).resolves.toEqual(store);

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('tenant_id = $1');
      expect(sql).toContain('store_id = $2');
      expect(sql).toContain('is_active = true');
      expect(params).toEqual(['t1', 's1']);
    });

    it('debe devolver null si no hay filas', async () => {
      dataSource.query.mockResolvedValue([]);

      await expect(repository.findStoreById('t1', 's1')).resolves.toBeNull();
    });
  });

  describe('insertOrder', () => {
    const order = { store_id: 's1', order_number: 7, source_screen_id: null, customer_name: null, note: null, total: '10.00' };
    const insert = async (extra: object = {}) => {
      manager.query.mockResolvedValue([{ order_id: 'o1', created_at: new Date() }]);
      await repository.transaction((tx) => tx.insertOrder('t1', { ...order, ...extra }));
      return manager.query.mock.calls[0] as [string, unknown[]];
    };

    it('debe guardar created_by con el usuario que cargo la orden', async () => {
      const [sql, params] = await insert({ created_by: 'u1' });

      expect(sql).toContain('created_by');
      expect(params).toEqual(['t1', 's1', 7, null, null, null, '10.00', 'u1']);
    });

    it('debe guardar created_by null en el autopedido publico', async () => {
      const [, params] = await insert();

      expect(params[7]).toBeNull();
      expect(params).toHaveLength(8);
    });
  });
});
