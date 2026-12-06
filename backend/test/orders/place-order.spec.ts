import { ConflictException } from '@nestjs/common';
import { placeOrder } from 'src/orders/application/place-order';

const BA = 'America/Argentina/Buenos_Aires';
const at = (local: string) => new Date(local);

const store = { store_id: 's1', name: 'Palermo', slug: 'palermo', whatsapp_number: null, timezone: BA };
const product = (extra: object = {}) => ({
  product_id: 'p1', category_id: 'c1', name: 'Agua', price: '1500.00', is_available: true, ...extra,
});

describe('placeOrder con reloj fijo', () => {
  const tx = {
    findProducts: jest.fn(),
    findProductSlots: jest.fn(),
    findCategorySlots: jest.fn(),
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

  it('is_available=false manda aunque las franjas contengan el instante', async () => {
    tx.findProducts.mockResolvedValue([product({ is_available: false })]);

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
});
