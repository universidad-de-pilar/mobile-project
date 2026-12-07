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
      const store = { store_id: 's1', name: 'Palermo', slug: 'palermo', whatsapp_number: null, timezone: 'America/Argentina/Buenos_Aires' };
      dataSource.query.mockResolvedValue([store]);

      await expect(repository.findStoreById('t1', 's1')).resolves.toEqual(store);

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(sql).toContain('tenant_id = $1');
      expect(sql).toContain('store_id = $2');
      expect(sql).toContain('is_active = true');
      expect(sql).toContain('timezone');
      expect(params).toEqual(['t1', 's1']);
    });

    it('debe devolver null si no hay filas', async () => {
      dataSource.query.mockResolvedValue([]);

      await expect(repository.findStoreById('t1', 's1')).resolves.toBeNull();
    });
  });

  describe('franjas del pedido', () => {
    it('debe leer los productos del menu del local con el agotado por lote', async () => {
      manager.query.mockResolvedValue([
        { product_id: 'p1', category_id: 'c1', name: 'Agua', price: '1500.00', sold_out: false },
      ]);

      const rows = await repository.transaction((tx) => tx.findProducts('t1', 's1', ['p1', 'p2']));

      const [sql, params] = manager.query.mock.calls[0];
      expect(sql).toContain('FROM menu_stores ms');
      expect(sql).toContain('JOIN menu_items mi');
      expect(sql).toContain('LEFT JOIN product_store_sold_out so');
      expect(sql).toContain('(so.product_id IS NOT NULL) AS sold_out');
      expect(sql).toContain('p.product_id = ANY($3::uuid[])');
      expect(params).toEqual(['t1', 's1', ['p1', 'p2']]);
      expect(rows).toEqual([{ product_id: 'p1', category_id: 'c1', name: 'Agua', price: '1500.00', sold_out: false }]);
    });

    it('debe leer las franjas de producto por lote y dejar la hora como HH:MM', async () => {
      manager.query.mockResolvedValue([
        { product_id: 'p1', days: 1, start: '08:00:00', end: '24:00:00' },
      ]);

      const rows = await repository.transaction((tx) => tx.findProductSlots('t1', ['p1']));

      const [sql, params] = manager.query.mock.calls[0];
      expect(sql).toContain('product_id = ANY($2::uuid[])');
      expect(sql).toContain('tenant_id = $1');
      expect(params).toEqual(['t1', ['p1']]);
      expect(rows).toEqual([{ product_id: 'p1', days: 1, start: '08:00', end: '24:00' }]);
    });

    it('debe leer las franjas de categoria y no consultar sin ids', async () => {
      manager.query.mockResolvedValue([{ category_id: 'c1', days: 2, start: '12:00:00', end: '15:00:00' }]);

      const rows = await repository.transaction((tx) => tx.findCategorySlots('t1', ['c1']));
      const empty = await repository.transaction((tx) => tx.findCategorySlots('t1', []));

      expect(rows).toEqual([{ category_id: 'c1', days: 2, start: '12:00', end: '15:00' }]);
      expect(empty).toEqual([]);
    });

    it('debe leer los precios condicionados por lote dentro de la transaccion', async () => {
      manager.query.mockResolvedValue([
        { product_id: 'p1', price_id: 'pr1', amount: '1200.00', from: '2026-12-01', to: '2026-12-31' },
        { product_id: 'p1', price_id: 'pr2', amount: '900.00', from: null, to: null },
      ]);

      const rows = await repository.transaction((tx) => tx.findProductPrices('t1', ['p1']));

      const [sql, params] = manager.query.mock.calls[0];
      expect(sql).toContain('FROM product_prices');
      expect(sql).toContain('to_char(valid_from, \'YYYY-MM-DD\') AS "from"');
      expect(sql).toContain('to_char(valid_to, \'YYYY-MM-DD\') AS "to"');
      expect(sql).toContain('tenant_id = $1');
      expect(sql).toContain('product_id = ANY($2::uuid[])');
      expect(params).toEqual(['t1', ['p1']]);
      expect(rows).toEqual([
        { product_id: 'p1', price_id: 'pr1', amount: '1200.00', from: '2026-12-01', to: '2026-12-31' },
        { product_id: 'p1', price_id: 'pr2', amount: '900.00', from: null, to: null },
      ]);
    });

    it('debe leer las franjas de los precios y no consultar sin ids', async () => {
      manager.query.mockResolvedValue([{ price_id: 'pr1', days: 64, start: '18:00:00', end: '20:00:00' }]);

      const rows = await repository.transaction((tx) => tx.findProductPriceSlots('t1', ['pr1']));
      const empty = await repository.transaction((tx) => tx.findProductPriceSlots('t1', []));

      const [sql, params] = manager.query.mock.calls[0];
      expect(sql).toContain('FROM product_price_slots');
      expect(sql).toContain('price_id = ANY($2::uuid[])');
      expect(params).toEqual(['t1', ['pr1']]);
      expect(rows).toEqual([{ price_id: 'pr1', days: 64, start: '18:00', end: '20:00' }]);
      expect(empty).toEqual([]);
    });
  });

  describe('insertOrder', () => {
    const order = {
      store_id: 's1', order_number: 7, source_screen_id: null, customer_name: null, note: null, total: '10.00',
      payment_method: null, payment_status: 'pendiente',
    };
    const insert = async (extra: object = {}) => {
      manager.query.mockResolvedValue([{ order_id: 'o1', created_at: new Date() }]);
      await repository.transaction((tx) => tx.insertOrder('t1', { ...order, ...extra } as any));
      return manager.query.mock.calls[0] as [string, unknown[]];
    };

    it('debe guardar created_by con el usuario que cargo la orden', async () => {
      const [sql, params] = await insert({ created_by: 'u1' });

      expect(sql).toContain('created_by');
      expect(params).toEqual(['t1', 's1', 7, null, null, null, '10.00', null, 'pendiente', 'u1']);
    });

    it('debe guardar created_by null en el autopedido publico', async () => {
      const [, params] = await insert();

      expect(params[9]).toBeNull();
      expect(params).toHaveLength(10);
    });

    it('debe guardar el medio elegido en el autopedido', async () => {
      const [sql, params] = await insert({ payment_method: 'cash' });

      expect(sql).toContain('payment_method');
      expect(params[7]).toBe('cash');
      expect(params[8]).toBe('pendiente');
    });
  });

  describe('list', () => {
    it('debe filtrar por estado de pago cuando se pide', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: 0 }])
        .mockResolvedValueOnce([]);

      await repository.list('t1', { store_id: 's1', payment_status: 'a_reembolsar', offset: 0, limit: 20 });

      const [countSql, countParams] = dataSource.query.mock.calls[0];
      const [sql, params] = dataSource.query.mock.calls[1];
      expect(countSql).toContain('o.payment_status = $3');
      expect(countParams).toEqual(['t1', 's1', 'a_reembolsar']);
      expect(sql).toContain('o.payment_status = $3');
      expect(params).toEqual(['t1', 's1', 'a_reembolsar', 20, 0]);
    });
  });

  describe('findById', () => {
    it('debe devolver el pago anidado con sus seis campos', async () => {
      dataSource.query.mockResolvedValueOnce([{ order_id: 'o1', payment: { method: 'cash', status: 'pendiente' } }]);
      dataSource.query.mockResolvedValueOnce([]);

      await repository.findById('t1', 'o1');

      const [sql] = dataSource.query.mock.calls[0];
      expect(sql).toContain("'method', o.payment_method");
      expect(sql).toContain("'status', o.payment_status");
      expect(sql).toContain("'confirmed_at', o.payment_confirmed_at");
      expect(sql).toContain("'refunded_by', o.refunded_by");
    });

    it('debe sumar el resumen del cobro de Mercado Pago al detalle (E3-9)', async () => {
      dataSource.query.mockResolvedValueOnce([{
        order_id: 'o1',
        mercadopago_charge: { charge_id: 'c1', status: 'pendiente' },
      }]);
      dataSource.query.mockResolvedValueOnce([]);

      await repository.findById('t1', 'o1');

      const [sql] = dataSource.query.mock.calls[0];
      const compact = sql.replace(/\s+/g, ' ');
      expect(compact).toContain('FROM mercadopago_charges mc');
      expect(compact).toContain("'charge_id', mc.charge_id");
      expect(compact).toContain("'mp_order_id', mc.mp_order_id");
      expect(compact).toContain('ORDER BY mc.created_at DESC LIMIT 1');
      expect(compact).toContain('AS mercadopago_charge');
    });
  });

  describe('changeStatus', () => {
    it('debe usar el ejecutor recibido para compartir la transaccion', async () => {
      const tx = { query: jest.fn().mockResolvedValue([[], 1]) };

      await expect(repository.changeStatus('t1', 'o1', 'generada', 'cancelada', 'u1', tx as any)).resolves.toBe(true);

      expect(tx.query).toHaveBeenCalledWith(expect.stringContaining('UPDATE orders SET status = $3'), ['t1', 'o1', 'cancelada', 'u1', 'generada']);
      expect(dataSource.query).not.toHaveBeenCalled();
    });
  });
});
