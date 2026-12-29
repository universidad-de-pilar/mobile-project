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

  describe('configuracion de entrega y horarios del local', () => {
    it('findStoreBySlug trae modos, envio y horarios del local', async () => {
      dataSource.query
        .mockResolvedValueOnce([{
          store_id: 's1', name: 'Palermo', slug: 'palermo', whatsapp_number: null, timezone: 'America/Argentina/Buenos_Aires',
          dine_in_enabled: true, pickup_enabled: true, delivery_enabled: true, shipping_amount: '500.00',
        }])
        .mockResolvedValueOnce([
          { days: 1, start: '08:00:00', end: '24:00:00' },
          { days: 2, start: '00:00:00', end: '02:00:00' },
        ]);

      const store = await repository.findStoreBySlug('t1', 'palermo');

      const [storeSql, storeParams] = dataSource.query.mock.calls[0];
      expect(storeSql).toContain('dine_in_enabled');
      expect(storeSql).toContain('shipping_amount');
      expect(storeParams).toEqual(['t1', 'palermo']);
      const [hoursSql, hoursParams] = dataSource.query.mock.calls[1];
      expect(hoursSql).toContain('FROM store_hours');
      expect(hoursParams).toEqual(['t1', 's1']);
      expect(store).toMatchObject({
        shipping_amount: '500.00', delivery_enabled: true,
        opening_hours: [
          { days: 1, start: '08:00', end: '24:00' },
          { days: 2, start: '00:00', end: '02:00' },
        ],
      });
    });

    it('findStoreBySlug devuelve null sin consultar horarios si el local no existe', async () => {
      dataSource.query.mockResolvedValueOnce([]);

      await expect(repository.findStoreBySlug('t1', 'nope')).resolves.toBeNull();
      expect(dataSource.query).toHaveBeenCalledTimes(1);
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

  describe('grupos y opciones del pedido', () => {
    const groupLink = {
      product_id: 'p1',
      group_id: 'g1',
      group_name: 'Tamaño',
      kind: 'variant',
      selection_type: 'single',
      min_select: 1,
      max_select: 1,
    };

    it('findProductOptionGroups filtra por tenant y lote y ordena por producto y sort_order', async () => {
      manager.query.mockResolvedValue([groupLink]);

      const rows = await repository.transaction((tx) =>
        tx.findProductOptionGroups('t1', ['p1', 'p2']),
      );

      const [sql, params] = manager.query.mock.calls[0] as [
        string,
        unknown[],
      ];
      expect(sql).toContain('FROM product_option_groups pog');
      expect(sql).toContain('JOIN option_groups og');
      expect(sql).toContain('og.name AS group_name');
      expect(sql).toContain('pog.tenant_id = $1');
      expect(sql).toContain('pog.product_id = ANY($2::uuid[])');
      expect(sql).toContain(
        'ORDER BY pog.product_id, pog.sort_order, pog.group_id',
      );
      expect(params).toEqual(['t1', ['p1', 'p2']]);
      expect(rows).toEqual([groupLink]);
    });

    it('findProductOptionGroups sin productos no consulta', async () => {
      await expect(
        repository.transaction((tx) => tx.findProductOptionGroups('t1', [])),
      ).resolves.toEqual([]);
      expect(manager.query).not.toHaveBeenCalled();
    });

    it('findOptions filtra por tenant y lote y ordena por grupo, sort_order y option_id', async () => {
      const option = {
        option_id: 'o1',
        group_id: 'g1',
        name: 'Grande',
        price_delta: '500.00',
        is_active: true,
        max_quantity: 1,
      };
      manager.query.mockResolvedValue([option]);

      const rows = await repository.transaction((tx) =>
        tx.findOptions('t1', ['g1', 'g2']),
      );

      const [sql, params] = manager.query.mock.calls[0] as [
        string,
        unknown[],
      ];
      expect(sql).toContain('FROM options');
      expect(sql).toContain('tenant_id = $1');
      expect(sql).toContain('group_id = ANY($2::uuid[])');
      expect(sql).toContain('ORDER BY group_id, sort_order, option_id');
      expect(params).toEqual(['t1', ['g1', 'g2']]);
      expect(rows).toEqual([option]);
    });

    it('findOptions sin grupos no consulta', async () => {
      await expect(
        repository.transaction((tx) => tx.findOptions('t1', [])),
      ).resolves.toEqual([]);
      expect(manager.query).not.toHaveBeenCalled();
    });
  });

  describe('insertOrder', () => {
    const order = {
      store_id: 's1', order_number: 7, source_screen_id: null, customer_name: null, note: null, total: '10.00',
      payment_method: null, payment_status: 'pendiente',
      delivery_mode: null, table_number: null, delivery_address: null, delivery_floor: null, delivery_phone: null,
      shipping_amount: null,
    };
    const insert = async (extra: object = {}) => {
      manager.query.mockResolvedValue([{ order_id: 'o1', created_at: new Date() }]);
      await repository.transaction((tx) => tx.insertOrder('t1', { ...order, ...extra } as any));
      return manager.query.mock.calls[0] as [string, unknown[]];
    };

    it('debe guardar created_by con el usuario que cargo la orden', async () => {
      const [sql, params] = await insert({ created_by: 'u1' });

      expect(sql).toContain('created_by');
      expect(params).toEqual(['t1', 's1', 7, null, null, null, '10.00', null, 'pendiente', 'u1', null, null, null, null, null, null]);
    });

    it('debe guardar created_by null en el autopedido publico', async () => {
      const [, params] = await insert();

      expect(params[9]).toBeNull();
      expect(params).toHaveLength(16);
    });

    it('debe guardar el medio elegido en el autopedido', async () => {
      const [sql, params] = await insert({ payment_method: 'cash' });

      expect(sql).toContain('payment_method');
      expect(params[7]).toBe('cash');
      expect(params[8]).toBe('pendiente');
    });

    it('debe guardar modo, mesa, datos de envio y snapshot del envio', async () => {
      const [sql, params] = await insert({
        delivery_mode: 'envio', delivery_address: 'Av. Santa Fe 1234', delivery_floor: 'Piso 3', delivery_phone: '11 2345-6789',
        shipping_amount: '500.00', total: '10.50',
      });

      expect(sql).toContain('delivery_mode');
      expect(params.slice(10)).toEqual(['envio', null, 'Av. Santa Fe 1234', 'Piso 3', '11 2345-6789', '500.00']);
    });
  });

  describe('list', () => {
    it('incluye modo, mesa y envio en el listado pero nunca direccion ni telefono', async () => {
      dataSource.query.mockResolvedValueOnce([{ total: 0 }]).mockResolvedValueOnce([]);

      await repository.list('t1', { store_id: 's1', offset: 0, limit: 20 });

      const [sql] = dataSource.query.mock.calls[1];
      expect(sql).toContain('o.delivery_mode, o.table_number, o.shipping_amount');
      expect(sql).not.toContain('delivery_address');
      expect(sql).not.toContain('delivery_floor');
      expect(sql).not.toContain('delivery_phone');
    });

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

  describe('listBoard', () => {
    it('consulta solo activas de las ultimas 24 horas con items anidados y cuenta las anteriores', async () => {
      const row = {
        order_id: 'o1', order_number: 1, store_id: 's1', status: 'generada', customer_name: 'Ana', note: null,
        total: '3500.00', delivery_mode: 'en_el_local', table_number: 'Mesa 1',
        payment: { method: 'cash', status: 'pendiente' }, created_at: new Date(), status_changed_at: new Date(),
        items: [{ line_number: 1, line_type: 'product', parent_line_number: null, group_name: null, product_name: 'Agua', quantity: 2 }],
      };
      dataSource.query.mockResolvedValueOnce([row]).mockResolvedValueOnce([{ older_active_count: 2 }]);

      const result = await repository.listBoard('t1', 's1');

      expect(result).toEqual({ rows: [row], older_active_count: 2 });
      const [sql, params] = dataSource.query.mock.calls[0];
      expect(params).toEqual(['t1', 's1']);
      expect(sql).toContain("o.status IN ('generada', 'en_preparacion', 'lista')");
      expect(sql).toContain("o.created_at >= now() - interval '24 hours'");
      expect(sql).toContain('ORDER BY o.created_at ASC, o.order_id ASC');
      expect(sql).toContain("json_build_object('method', o.payment_method, 'status', o.payment_status) AS payment");
      expect(sql).toContain("'line_type', i.line_type");
      expect(sql).toContain("'group_name', i.group_name");
      expect(sql).toContain("'product_name', i.product_name");
      expect(sql).toContain('ORDER BY i.line_number');
      expect(sql).toContain('i.tenant_id = o.tenant_id');
      expect(sql).not.toContain('unit_price');
      expect(sql).not.toContain('line_total');
      expect(sql).not.toContain('delivery_address');
      expect(sql).not.toContain('delivery_floor');
      expect(sql).not.toContain('delivery_phone');
      const [countSql, countParams] = dataSource.query.mock.calls[1];
      expect(countSql).toContain("o.status IN ('generada', 'en_preparacion', 'lista')");
      expect(countSql).toContain("o.created_at < now() - interval '24 hours'");
      expect(countSql).toContain('count(*)::int AS older_active_count');
      expect(countParams).toEqual(['t1', 's1']);
    });
  });

  describe('findTracking', () => {
    it('filtra por tenant y ventana de 7 dias, sin exigir local activo, y arma store y tenant', async () => {
      dataSource.query.mockResolvedValueOnce([{
        order_number: 12, status: 'en_preparacion', delivery_mode: 'retiro', table_number: null,
        store_name: 'Palermo', store_slug: 'palermo', tenant_name: 'UNPILAR',
      }]);

      const tracking = await repository.findTracking('t1', 'o1');

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(params).toEqual(['t1', 'o1']);
      expect(sql).toContain('o.tenant_id = $1 AND o.order_id = $2');
      expect(sql).toContain("o.created_at >= now() - interval '7 days'");
      expect(sql).toContain('JOIN stores s ON s.store_id = o.store_id AND s.tenant_id = o.tenant_id');
      expect(sql).toContain('JOIN tenants t ON t.tenant_id = o.tenant_id');
      expect(sql).not.toContain('is_active');
      expect(sql).not.toContain('customer_name');
      expect(sql).not.toContain('note');
      expect(sql).not.toContain('total');
      expect(sql).not.toContain('payment_');
      expect(tracking).toEqual({
        order_number: 12, status: 'en_preparacion', delivery_mode: 'retiro', table_number: null,
        store: { name: 'Palermo', slug: 'palermo' }, tenant: { name: 'UNPILAR' },
      });
    });

    it('debe devolver null si no hay fila', async () => {
      dataSource.query.mockResolvedValueOnce([]);

      await expect(repository.findTracking('t1', 'o1')).resolves.toBeNull();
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

    it('debe incluir los datos de entrega anidados solo en el detalle', async () => {
      dataSource.query.mockResolvedValueOnce([{
        order_id: 'o1', delivery_mode: 'envio', delivery: { address: 'Av. 1', floor: null, phone: '11 2345-6789' },
      }]);
      dataSource.query.mockResolvedValueOnce([]);

      const detail = await repository.findById('t1', 'o1');

      const [sql] = dataSource.query.mock.calls[0];
      const compact = sql.replace(/\s+/g, ' ');
      expect(compact).toContain("'address', od.delivery_address");
      expect(compact).toContain("'floor', od.delivery_floor");
      expect(compact).toContain("'phone', od.delivery_phone");
      expect(compact).toContain('JOIN orders od ON od.order_id = detail.order_id AND od.tenant_id = $1');
      expect(detail?.delivery).toEqual({ address: 'Av. 1', floor: null, phone: '11 2345-6789' });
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

  describe('insertItems por lote', () => {
    const parent = {
      line_number: 1, line_type: 'product' as const, parent_line_number: null, group_id: null, group_name: null,
      option_id: null, product_id: 'p1', product_name: 'Pizza', unit_price: '1500.00', quantity: 2,
    };
    const child = {
      line_number: 2, line_type: 'option' as const, parent_line_number: 1, group_id: 'g1', group_name: 'Tamaño',
      option_id: 'o1', product_id: null, product_name: 'Grande', unit_price: '500.00', quantity: 2,
    };

    it('debe insertar todas las lineas con un solo INSERT ... SELECT unnest, padres antes que hijas', async () => {
      manager.query.mockResolvedValue([]);

      await repository.transaction((tx) => tx.insertItems('t1', 'o1', [parent, child]));

      expect(manager.query).toHaveBeenCalledTimes(1);
      const [sql, params] = manager.query.mock.calls[0];
      expect(sql).toContain('INSERT INTO order_items');
      expect(sql).toContain('FROM unnest(');
      expect(sql).toContain('ORDER BY v.line_number');
      expect(sql).not.toContain('line_total');
      expect(params).toEqual([
        'o1', 't1',
        [1, 2], ['product', 'option'], [null, 1], [null, 'g1'], [null, 'Tamaño'], [null, 'o1'],
        ['p1', null], ['Pizza', 'Grande'], ['1500.00', '500.00'], [2, 2],
      ]);
    });

    it('sin lineas no debe consultar', async () => {
      await repository.transaction((tx) => tx.insertItems('t1', 'o1', []));

      expect(manager.query).not.toHaveBeenCalled();
    });
  });

  describe('lectura jerarquica', () => {
    it('items_count cuenta solo lineas product', async () => {
      dataSource.query.mockResolvedValueOnce([{ total: 0 }]).mockResolvedValueOnce([]);

      await repository.list('t1', { store_id: 's1', offset: 0, limit: 20 });

      const [sql] = dataSource.query.mock.calls[1];
      expect(sql).toContain("i.line_type = 'product'");
    });

    it('findById lee line_type, parent_line_number, group_name y option_id en orden de linea', async () => {
      dataSource.query.mockResolvedValueOnce([{ order_id: 'o1' }]).mockResolvedValueOnce([]);

      await repository.findById('t1', 'o1');

      const [sql] = dataSource.query.mock.calls[1];
      expect(sql).toContain('line_type, parent_line_number, group_name, option_id');
      expect(sql).toContain('ORDER BY line_number');
    });
  });

  describe('estructura de combos y hijos', () => {
    it('findComboStructures agrupa slots e items con LEFT JOIN y orden canonico', async () => {
      manager.query.mockResolvedValue([
        { combo_id: 'c1', slot_id: 's1', slot_name: 'Fijo', kind: 'fixed', min_select: 1, max_select: 1, slot_sort_order: 0,
          slot_item_id: 'si1', product_id: 'p1', quantity: 1, price_delta: '0.00', is_default: true, item_sort_order: 0 },
        { combo_id: 'c1', slot_id: 's2', slot_name: 'Elegir', kind: 'choice', min_select: 0, max_select: 2, slot_sort_order: 1,
          slot_item_id: null, product_id: null, quantity: null, price_delta: null, is_default: null, item_sort_order: null },
      ]);

      const combos = await repository.transaction((tx) => tx.findComboStructures('t1', ['c1']));

      const [sql, params] = manager.query.mock.calls[0];
      expect(sql).toContain('FROM combo_slots s');
      expect(sql).toContain('LEFT JOIN combo_slot_items i');
      expect(sql).toContain('s.combo_id = ANY($2::uuid[])');
      expect(sql).toContain('ORDER BY s.combo_id, s.sort_order, s.slot_id, i.sort_order, i.slot_item_id');
      expect(params).toEqual(['t1', ['c1']]);
      expect(combos).toEqual([{
        combo_id: 'c1',
        slots: [
          { slot_id: 's1', name: 'Fijo', kind: 'fixed', min_select: 1, max_select: 1, sort_order: 0,
            items: [{ slot_item_id: 'si1', product_id: 'p1', quantity: 1, price_delta: '0.00', is_default: true, sort_order: 0 }] },
          { slot_id: 's2', name: 'Elegir', kind: 'choice', min_select: 0, max_select: 2, sort_order: 1, items: [] },
        ],
      }]);
    });

    it('findComboStructures sin combos no consulta', async () => {
      await expect(repository.transaction((tx) => tx.findComboStructures('t1', []))).resolves.toEqual([]);
      expect(manager.query).not.toHaveBeenCalled();
    });

    it('findComboSlotItems devuelve la asignacion del tenant para distinguir not_found de not_assigned', async () => {
      manager.query.mockResolvedValue([{ slot_item_id: 'si1', slot_id: 's1', combo_id: 'c1' }]);

      const rows = await repository.transaction((tx) => tx.findComboSlotItems('t1', ['si1']));

      const [sql, params] = manager.query.mock.calls[0];
      expect(sql).toContain('FROM combo_slot_items i');
      expect(sql).toContain('i.slot_item_id = ANY($2::uuid[])');
      expect(params).toEqual(['t1', ['si1']]);
      expect(rows).toEqual([{ slot_item_id: 'si1', slot_id: 's1', combo_id: 'c1' }]);
      await expect(repository.transaction((tx) => tx.findComboSlotItems('t1', []))).resolves.toEqual([]);
    });

    it('findProductsByIds lee los hijos sin JOIN al menu y con agotado por local', async () => {
      manager.query.mockResolvedValue([
        { product_id: 'p1', name: 'Hamburguesa', category_id: 'c1', product_type: 'simple', sold_out: false },
      ]);

      const rows = await repository.transaction((tx) => tx.findProductsByIds('t1', 's1', ['p1']));

      const [sql, params] = manager.query.mock.calls[0];
      expect(sql).toContain('FROM products p');
      expect(sql).not.toContain('menu_items');
      expect(sql).toContain('product_store_sold_out');
      expect(params).toEqual(['t1', 's1', ['p1']]);
      expect(rows).toEqual([{ product_id: 'p1', name: 'Hamburguesa', category_id: 'c1', product_type: 'simple', sold_out: false }]);
      await expect(repository.transaction((tx) => tx.findProductsByIds('t1', 's1', []))).resolves.toEqual([]);
    });
  });
});
