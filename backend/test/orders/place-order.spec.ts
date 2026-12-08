import { ConflictException } from '@nestjs/common';
import { placeOrder } from 'src/orders/application/place-order';

const BA = 'America/Argentina/Buenos_Aires';
const at = (local: string) => new Date(local);

const store = { store_id: 's1', name: 'Palermo', slug: 'palermo', whatsapp_number: null, timezone: BA };
const product = (extra: object = {}) => ({
  product_id: 'p1', category_id: 'c1', name: 'Agua', price: '1500.00', sold_out: false, ...extra,
});

describe('placeOrder con reloj fijo', () => {
  const tx = {
    findProducts: jest.fn(),
    findProductSlots: jest.fn(),
    findCategorySlots: jest.fn(),
    findProductPrices: jest.fn(),
    findProductPriceSlots: jest.fn(),
    findProductOptionGroups: jest.fn(),
    findOptions: jest.fn(),
    isActiveScreen: jest.fn(),
    nextOrderNumber: jest.fn(),
    insertOrder: jest.fn(),
    insertItems: jest.fn(),
  };
  const orderRepository = { transaction: jest.fn((work: any) => work(tx)) };
  const items = [{ product_id: 'p1', quantity: 2 }];

  beforeEach(() => {
    jest.clearAllMocks();
    tx.findProducts.mockResolvedValue([product()]);
    tx.findProductSlots.mockResolvedValue([]);
    tx.findCategorySlots.mockResolvedValue([]);
    tx.findProductPrices.mockResolvedValue([]);
    tx.findProductPriceSlots.mockResolvedValue([]);
    tx.findProductOptionGroups.mockResolvedValue([]);
    tx.findOptions.mockResolvedValue([]);
    tx.isActiveScreen.mockResolvedValue(true);
    tx.nextOrderNumber.mockResolvedValue(50);
    tx.insertOrder.mockResolvedValue({ order_id: 'o1', created_at: new Date('2026-12-07T12:00:00Z') });
    tx.insertItems.mockResolvedValue(undefined);
  });

  const run = (now: Date) => placeOrder(orderRepository as any, 't1', store, { items }, null, now);

  it('sin franjas registra la orden con el total recalculado', async () => {
    const result = await run(at('2026-12-07T12:00:00-03:00'));

    expect(result).toMatchObject({ order_number: 50, total: '3000.00' });
    expect(tx.insertOrder).toHaveBeenCalled();
  });

  it('fuera de la franja lanza 409 out_of_schedule sin guardar ni consumir numero', async () => {
    tx.findProductSlots.mockResolvedValue([{ product_id: 'p1', days: 1, start: '08:00', end: '12:00' }]);

    const error: any = await run(at('2026-12-07T12:00:00-03:00')).catch((e) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({
      code: 'PRODUCTS_UNAVAILABLE', details: [{ product_id: 'p1', name: 'Agua', reason: 'out_of_schedule' }],
    });
    expect(tx.nextOrderNumber).not.toHaveBeenCalled();
    expect(tx.insertOrder).not.toHaveBeenCalled();
    expect(tx.insertItems).not.toHaveBeenCalled();
  });

  it('en el borde de inicio esta dentro y en el de fin esta fuera', async () => {
    tx.findProductSlots.mockResolvedValue([{ product_id: 'p1', days: 1, start: '08:00', end: '12:00' }]);

    await expect(run(at('2026-12-07T08:00:00-03:00'))).resolves.toMatchObject({ order_number: 50 });
    await expect(run(at('2026-12-07T12:00:00-03:00'))).rejects.toBeInstanceOf(ConflictException);
  });

  it('sold_out=true manda aunque las franjas contengan el instante', async () => {
    tx.findProducts.mockResolvedValue([product({ sold_out: true })]);

    const error: any = await run(at('2026-12-07T09:00:00-03:00')).catch((e) => e);

    expect(error.getResponse()).toMatchObject({ details: [{ product_id: 'p1', reason: 'unavailable' }] });
    expect(tx.findProductSlots).not.toHaveBeenCalled();
  });

  it('interseca la franja de la categoria con la del producto', async () => {
    tx.findProductSlots.mockResolvedValue([{ product_id: 'p1', days: 1, start: '10:00', end: '11:00' }]);
    tx.findCategorySlots.mockResolvedValue([{ category_id: 'c1', days: 1, start: '08:00', end: '12:00' }]);

    await expect(run(at('2026-12-07T10:30:00-03:00'))).resolves.toMatchObject({ order_number: 50 });
    await expect(run(at('2026-12-07T11:30:00-03:00'))).rejects.toBeInstanceOf(ConflictException);
  });

  it('franja nocturna en dos tramos con dias rotados', async () => {
    tx.findProductSlots.mockResolvedValue([
      { product_id: 'p1', days: 96, start: '20:00', end: '24:00' },
      { product_id: 'p1', days: 65, start: '00:00', end: '02:00' },
    ]);

    await expect(run(at('2026-12-13T01:00:00-03:00'))).resolves.toMatchObject({ order_number: 50 }); // domingo 01:00
    await expect(run(at('2026-12-14T01:00:00-03:00'))).resolves.toMatchObject({ order_number: 50 }); // lunes 01:00
    await expect(run(at('2026-12-14T03:00:00-03:00'))).rejects.toBeInstanceOf(ConflictException);
  });

  it('acepta una franja 20:00-24:00 a las 23:59 y la rechaza a las 00:00 del dia siguiente', async () => {
    tx.findProductSlots.mockResolvedValue([{ product_id: 'p1', days: 1, start: '20:00', end: '24:00' }]);

    await expect(run(at('2026-12-07T23:59:00-03:00'))).resolves.toMatchObject({ order_number: 50 });
    await expect(run(at('2026-12-08T00:00:00-03:00'))).rejects.toBeInstanceOf(ConflictException);
  });

  it('evalua en la zona del local y no en la del servidor', async () => {
    tx.findProductSlots.mockResolvedValue([{ product_id: 'p1', days: 1, start: '22:00', end: '23:59' }]);
    const instant = new Date('2026-12-08T02:00:00Z'); // lunes 23:00 en BA, martes 16:00 en Kiritimati

    await expect(run(instant)).resolves.toMatchObject({ order_number: 50 });
    await expect(placeOrder(orderRepository as any, 't1', { ...store, timezone: 'Pacific/Kiritimati' }, { items }, null, instant))
      .rejects.toBeInstanceOf(ConflictException);
  });

  describe('precio vigente', () => {
    const cond = (extra: object = {}) => ({
      product_id: 'p1', price_id: 'pr1', amount: '1000.00', from: null, to: null, ...extra,
    });
    const unitPrice = () => tx.insertItems.mock.calls[0][2][0].unit_price;

    it('debe cobrar el condicionado cuando aplica y recalcular el total', async () => {
      tx.findProductPrices.mockResolvedValue([cond({ from: '2026-12-01', to: '2026-12-31' })]);

      const result = await run(at('2026-12-07T12:00:00-03:00'));

      expect(result.total).toBe('2000.00');
      expect(unitPrice()).toBe('1000.00');
      expect(tx.findProductPrices).toHaveBeenCalledWith('t1', ['p1']);
      expect(tx.findProductPriceSlots).toHaveBeenCalledWith('t1', ['pr1']);
    });

    it('debe usar el base si ningun condicionado aplica', async () => {
      tx.findProductPrices.mockResolvedValue([cond({ from: '2027-01-01', to: '2027-01-31' })]);
      tx.findProductPriceSlots.mockResolvedValue([{ price_id: 'pr1', days: 1, start: '08:00', end: '12:00' }]);

      const result = await run(at('2026-12-07T12:00:00-03:00'));

      expect(result.total).toBe('3000.00');
      expect(unitPrice()).toBe('1500.00');
    });

    it('debe tratar las fechas como inclusivas en la zona del local', async () => {
      tx.findProductPrices.mockResolvedValue([cond({ from: '2026-12-07', to: '2026-12-07' })]);

      // 02:00Z del 8 son las 23:00 del 7 en Buenos Aires.
      await expect(run(new Date('2026-12-08T02:00:00Z'))).resolves.toMatchObject({ total: '2000.00' });
      // 03:00Z del 8 ya es el 8 local.
      await expect(run(new Date('2026-12-08T03:00:00Z'))).resolves.toMatchObject({ total: '3000.00' });
    });

    it('un precio vencido nunca aplica', async () => {
      tx.findProductPrices.mockResolvedValue([cond({ from: '2026-01-01', to: '2026-01-31' })]);

      const result = await run(at('2026-12-07T12:00:00-03:00'));

      expect(result.total).toBe('3000.00');
      expect(unitPrice()).toBe('1500.00');
    });

    it('franjas sin fechas aplican todos los dias con fin exclusivo', async () => {
      tx.findProductPrices.mockResolvedValue([cond()]);
      tx.findProductPriceSlots.mockResolvedValue([{ price_id: 'pr1', days: 1, start: '11:00', end: '12:00' }]);

      await expect(run(at('2026-12-07T11:00:00-03:00'))).resolves.toMatchObject({ total: '2000.00' });
      await expect(run(at('2026-12-07T12:00:00-03:00'))).resolves.toMatchObject({ total: '3000.00' });
    });

    it('fechas sin franjas aplican todo el dia', async () => {
      tx.findProductPrices.mockResolvedValue([cond({ from: null, to: '2026-12-31' })]);

      await expect(run(at('2026-12-07T00:00:00-03:00'))).resolves.toMatchObject({ total: '2000.00' });
      await expect(run(at('2026-12-07T23:59:00-03:00'))).resolves.toMatchObject({ total: '2000.00' });
    });

    it('franja nocturna en dos tramos', async () => {
      tx.findProductPrices.mockResolvedValue([cond()]);
      tx.findProductPriceSlots.mockResolvedValue([
        { price_id: 'pr1', days: 96, start: '20:00', end: '24:00' },
        { price_id: 'pr1', days: 65, start: '00:00', end: '02:00' },
      ]);

      await expect(run(at('2026-12-14T01:00:00-03:00'))).resolves.toMatchObject({ total: '2000.00' }); // lunes 01:00
      await expect(run(at('2026-12-14T03:00:00-03:00'))).resolves.toMatchObject({ total: '3000.00' });
    });

    it('debe elegir el vigente entre varios condicionados por fecha', async () => {
      tx.findProductPrices.mockResolvedValue([
        cond({ price_id: 'old', amount: '1100.00', from: '2026-01-01', to: '2026-01-31' }),
        cond({ price_id: 'new', amount: '900.00', from: '2026-12-01', to: '2026-12-31' }),
      ]);
      tx.findProductPriceSlots.mockResolvedValue([{ price_id: 'old', days: 127, start: '00:00', end: '24:00' }]);

      const result = await run(at('2026-12-07T12:00:00-03:00'));

      expect(result.total).toBe('1800.00');
      expect(unitPrice()).toBe('900.00');
    });
  });

  describe('opciones y variantes', () => {
    const variant = { product_id: 'p1', group_id: 'g1', group_name: 'Tamaño', kind: 'variant', selection_type: 'single', min_select: 1, max_select: 1 };
    const extras = { product_id: 'p1', group_id: 'g2', group_name: 'Extras', kind: 'modifier', selection_type: 'multiple', min_select: 0, max_select: 2 };
    const option = (extra: object = {}) => ({
      option_id: 'o1', group_id: 'g1', name: 'Grande', price_delta: '500.00', is_active: true, max_quantity: 1, ...extra,
    });
    const runWith = (items: object[], now = at('2026-12-07T12:00:00-03:00')) =>
      placeOrder(orderRepository as any, 't1', store, { items } as any, null, now);
    const invalidOf = async (items: object[]) => {
      const error: any = await runWith(items).catch((e) => e);
      expect(error.getResponse()).toMatchObject({ code: 'INVALID_OPTIONS' });
      return error.getResponse().details as { reason: string }[];
    };

    beforeEach(() => {
      tx.findProductOptionGroups.mockResolvedValue([variant]);
      tx.findOptions.mockResolvedValue([option()]);
    });

    it('debe cobrar el padre vigente y cada hija como delta x (opcion x padre), en numeracion depth-first', async () => {
      tx.findProductOptionGroups.mockResolvedValue([variant, extras]);
      tx.findOptions.mockResolvedValue([
        option(),
        option({ option_id: 'o2', group_id: 'g2', name: 'Queso extra', price_delta: '150.00', max_quantity: 2 }),
      ]);

      const result: any = await runWith([
        { product_id: 'p1', quantity: 2, options: [{ option_id: 'o1', quantity: 1 }, { option_id: 'o2', quantity: 2 }] },
      ]);

      expect(tx.findProductOptionGroups).toHaveBeenCalledWith('t1', ['p1']);
      expect(tx.findOptions).toHaveBeenCalledWith('t1', ['g1', 'g2']);
      expect(result.total).toBe('4600.00'); // 3000 + 500x2 + 150x4
      expect(result.items).toEqual([
        { line_number: 1, line_type: 'product', parent_line_number: null, group_id: null, group_name: null, option_id: null, product_id: 'p1', product_name: 'Agua', unit_price: '1500.00', quantity: 2, line_total: '3000.00' },
        { line_number: 2, line_type: 'option', parent_line_number: 1, group_id: 'g1', group_name: 'Tamaño', option_id: 'o1', product_id: null, product_name: 'Grande', unit_price: '500.00', quantity: 2, line_total: '1000.00' },
        { line_number: 3, line_type: 'option', parent_line_number: 1, group_id: 'g2', group_name: 'Extras', option_id: 'o2', product_id: null, product_name: 'Queso extra', unit_price: '150.00', quantity: 4, line_total: '600.00' },
      ]);
      expect(tx.insertItems).toHaveBeenCalledWith('t1', 'o1', result.items.map(({ line_total, ...item }: any) => item));
    });

    it('debe numerar cada padre con sus hijas y permitir el mismo producto con opciones distintas', async () => {
      tx.findProductOptionGroups.mockResolvedValue([{ ...extras, min_select: 0 }]);
      tx.findOptions.mockResolvedValue([option({ group_id: 'g2' })]);

      const result: any = await runWith([
        { product_id: 'p1', quantity: 1, options: [{ option_id: 'o1' }] },
        { product_id: 'p1', quantity: 1, options: [] },
      ]);

      expect(result.items.map((line: any) => [line.line_number, line.line_type, line.parent_line_number])).toEqual([
        [1, 'product', null], [2, 'option', 1], [3, 'product', null],
      ]);
    });

    it('debe rechazar el grupo obligatorio ausente con 400 INVALID_OPTIONS y no guardar', async () => {
      const details = await invalidOf([{ product_id: 'p1', quantity: 1 }]);

      expect(details).toEqual([{ line_index: 0, group_id: 'g1', reason: 'group_missing' }]);
      expect(tx.nextOrderNumber).not.toHaveBeenCalled();
      expect(tx.insertItems).not.toHaveBeenCalled();
    });

    it('debe rechazar min y max de seleccion de un grupo multiple', async () => {
      tx.findProductOptionGroups.mockResolvedValue([{ ...extras, group_id: 'g2', min_select: 2, max_select: 3 }]);
      tx.findOptions.mockResolvedValue([
        option({ group_id: 'g2', option_id: 'o1' }),
        option({ group_id: 'g2', option_id: 'o2' }),
        option({ group_id: 'g2', option_id: 'o3' }),
      ]);

      expect(await invalidOf([{ product_id: 'p1', quantity: 1, options: [{ option_id: 'o1' }] }]))
        .toContainEqual({ line_index: 0, group_id: 'g2', reason: 'selection_min' });

      tx.findProductOptionGroups.mockResolvedValue([{ ...extras, group_id: 'g2', min_select: 0, max_select: 1 }]);
      expect(await invalidOf([{ product_id: 'p1', quantity: 1, options: [{ option_id: 'o1' }, { option_id: 'o2' }] }]))
        .toContainEqual({ line_index: 0, group_id: 'g2', reason: 'selection_max' });
    });

    it('debe rechazar la variante elegida dos veces y una opcion repetida en la linea', async () => {
      tx.findProductOptionGroups.mockResolvedValue([{ ...variant, min_select: 0 }, { ...extras, max_select: 2 }]);
      tx.findOptions.mockResolvedValue([option(), option({ option_id: 'o2', group_id: 'g2' })]);

      expect(await invalidOf([{ product_id: 'p1', quantity: 1, options: [{ option_id: 'o1' }, { option_id: 'o1' }] }]))
        .toEqual([{ line_index: 0, option_id: 'o1', reason: 'option_duplicated' }]);
    });

    it('debe distinguir option_not_found de option_not_assigned con la union de grupos del pedido', async () => {
      const other = { product_id: 'p2', category_id: 'c1', name: 'Soda', price: '1800.00', sold_out: false };
      tx.findProducts.mockResolvedValue([product(), other]);
      tx.findProductOptionGroups.mockResolvedValue([variant, { ...extras, product_id: 'p2' }]);
      tx.findOptions.mockResolvedValue([option(), option({ option_id: 'o2', group_id: 'g2', name: 'Queso' })]);

      const details = await invalidOf([
        { product_id: 'p1', quantity: 1, options: [{ option_id: 'o1' }, { option_id: 'o2' }] },
        { product_id: 'p2', quantity: 1, options: [{ option_id: 'nope' }] },
      ]);

      expect(details).toEqual([
        { line_index: 0, option_id: 'o2', reason: 'option_not_assigned' },
        { line_index: 1, option_id: 'nope', reason: 'option_not_found' },
      ]);
    });

    it('debe rechazar una cantidad de opcion fuera de 1..max_quantity', async () => {
      tx.findProductOptionGroups.mockResolvedValue([{ ...extras, min_select: 0 }]);
      tx.findOptions.mockResolvedValue([option({ group_id: 'g2', max_quantity: 2 })]);

      expect(await invalidOf([{ product_id: 'p1', quantity: 1, options: [{ option_id: 'o1', quantity: 3 }] }]))
        .toEqual([{ line_index: 0, option_id: 'o1', reason: 'quantity_range' }]);
    });

    it('debe rechazar dos lineas con la misma configuracion (duplicado exacto)', async () => {
      tx.findProductOptionGroups.mockResolvedValue([{ ...variant, min_select: 0 }]);

      expect(await invalidOf([
        { product_id: 'p1', quantity: 1, options: [{ option_id: 'o1' }] },
        { product_id: 'p1', quantity: 2, options: [{ option_id: 'o1' }] },
      ])).toContainEqual({ line_index: 1, reason: 'line_duplicated' });
    });

    it('debe aceptar exactamente 500 lineas totales', async () => {
      const nineOptions = Array.from({ length: 9 }, (_, i) => option({ option_id: `o${i}`, group_id: 'g2' }));
      const products = Array.from({ length: 50 }, (_, i) => product({ product_id: `p${i}` }));
      tx.findProducts.mockResolvedValue(products);
      tx.findProductOptionGroups.mockResolvedValue(
        products.flatMap((p: { product_id: string }) => [
          { ...variant, product_id: p.product_id, min_select: 0 },
          { ...extras, product_id: p.product_id, max_select: 9 },
        ]),
      );
      tx.findOptions.mockResolvedValue(nineOptions);

      const items = products.map((p: { product_id: string }) => ({
        product_id: p.product_id, quantity: 1, options: nineOptions.map((o) => ({ option_id: o.option_id })),
      }));

      const result: any = await runWith(items);

      expect(result.items).toHaveLength(500);
      expect(tx.insertItems).toHaveBeenCalledTimes(1);
    });

    it('debe rechazar mas de 500 lineas totales', async () => {
      const tenOptions = Array.from({ length: 10 }, (_, i) => option({ option_id: `o${i}`, group_id: 'g2' }));
      tx.findProductOptionGroups.mockResolvedValue([{ ...variant, min_select: 0 }, { ...extras, max_select: 10 }]);
      tx.findOptions.mockResolvedValue(tenOptions);

      const items = Array.from({ length: 50 }, () => ({
        product_id: 'p1', quantity: 1, options: tenOptions.map((o) => ({ option_id: o.option_id })),
      }));

      expect(await invalidOf(items)).toContainEqual({ reason: 'lines_limit' });
    });

    it('debe responder 409 option_unavailable si una opcion se desactivo', async () => {
      tx.findOptions.mockResolvedValue([option({ is_active: false })]);

      const error: any = await runWith([{ product_id: 'p1', quantity: 1, options: [{ option_id: 'o1' }] }]).catch((e) => e);

      expect(error.getResponse()).toMatchObject({
        code: 'PRODUCTS_UNAVAILABLE',
        details: [{ product_id: 'p1', name: 'Agua', reason: 'option_unavailable', option_id: 'o1' }],
      });
      expect(tx.nextOrderNumber).not.toHaveBeenCalled();
      expect(tx.insertItems).not.toHaveBeenCalled();
    });

    it('la cantidad ausente de la opcion equivale a 1', async () => {
      const result: any = await runWith([{ product_id: 'p1', quantity: 3, options: [{ option_id: 'o1' }] }]);

      expect(result.items[1]).toMatchObject({ quantity: 3, line_total: '1500.00' });
    });
  });
});
