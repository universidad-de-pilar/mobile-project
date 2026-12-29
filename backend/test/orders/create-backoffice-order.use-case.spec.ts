import { ConflictException, NotFoundException } from '@nestjs/common';
import { CreateBackofficeOrderUseCase } from 'src/orders/application/create-backoffice-order.use-case';

describe('CreateBackofficeOrderUseCase', () => {
  const store = { store_id: 's1', name: 'Palermo', slug: 'palermo', whatsapp_number: '+5491112345678', timezone: 'America/Argentina/Buenos_Aires' };
  const createdAt = new Date('2026-11-02T15:30:00.000Z');
  const tx = {
    findProducts: jest.fn(),
    findProductSlots: jest.fn(),
    findCategorySlots: jest.fn(),
    findProductPrices: jest.fn(),
    findProductPriceSlots: jest.fn(),
    findProductOptionGroups: jest.fn(),
    findOptions: jest.fn(),
    findComboStructures: jest.fn(),
    findComboSlotItems: jest.fn(),
    findProductsByIds: jest.fn(),
    isActiveScreen: jest.fn(),
    nextOrderNumber: jest.fn(),
    insertOrder: jest.fn(),
    insertItems: jest.fn(),
  };
  const orderRepository = { findStoreById: jest.fn(), transaction: jest.fn((work: any) => work(tx)) };
  const tenantRepository = { allowedStoreIds: jest.fn() };
  const useCase = new CreateBackofficeOrderUseCase(orderRepository as any, tenantRepository as any);
  const agua = { product_id: 'p1', category_id: 'c1', name: 'Agua 500 ml', price: '1500.00', sold_out: false };
  const sandwich = { product_id: 'p2', category_id: 'c1', name: 'Sándwich', price: '8500.00', sold_out: false };

  const dto = (extra: object = {}) => ({
    store_id: 's1',
    items: [{ product_id: 'p1', quantity: 2 }, { product_id: 'p2', quantity: 1 }],
    customer_name: 'Ana', note: 'Sin hielo', ...extra,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    orderRepository.findStoreById.mockResolvedValue(store);
    tenantRepository.allowedStoreIds.mockResolvedValue(null);
    tx.findProducts.mockResolvedValue([agua, sandwich]);
    tx.findProductSlots.mockResolvedValue([]);
    tx.findCategorySlots.mockResolvedValue([]);
    tx.findProductPrices.mockResolvedValue([]);
    tx.findProductPriceSlots.mockResolvedValue([]);
    tx.findProductOptionGroups.mockResolvedValue([]);
    tx.findOptions.mockResolvedValue([]);
    tx.findComboStructures.mockResolvedValue([]);
    tx.findComboSlotItems.mockResolvedValue([]);
    tx.findProductsByIds.mockResolvedValue([]);
    tx.nextOrderNumber.mockResolvedValue(124);
    tx.insertOrder.mockResolvedValue({ order_id: 'o1', created_at: createdAt });
    tx.insertItems.mockResolvedValue(undefined);
  });

  it('debe lanzar 404 STORE_NOT_FOUND si el local no existe, esta inactivo o es de otro tenant', async () => {
    orderRepository.findStoreById.mockResolvedValue(null);

    const error: any = await useCase.execute('t1', 'u1', dto()).catch((e) => e);

    expect(error).toBeInstanceOf(NotFoundException);
    expect(error.getResponse()).toMatchObject({ code: 'STORE_NOT_FOUND' });
    expect(orderRepository.findStoreById).toHaveBeenCalledWith('t1', 's1');
    expect(orderRepository.transaction).not.toHaveBeenCalled();
  });

  it('debe lanzar 404 STORE_NOT_FOUND si el empleado no tiene el local asignado', async () => {
    tenantRepository.allowedStoreIds.mockResolvedValue(['s2']);

    const error: any = await useCase.execute('t1', 'u1', dto()).catch((e) => e);

    expect(error).toBeInstanceOf(NotFoundException);
    expect(error.getResponse()).toMatchObject({ code: 'STORE_NOT_FOUND' });
    expect(tenantRepository.allowedStoreIds).toHaveBeenCalledWith('t1', 'u1');
    expect(orderRepository.transaction).not.toHaveBeenCalled();
  });

  it('debe lanzar 404 si el empleado no tiene ningun local asignado', async () => {
    tenantRepository.allowedStoreIds.mockResolvedValue([]);

    await expect(useCase.execute('t1', 'u1', dto())).rejects.toBeInstanceOf(NotFoundException);
    expect(orderRepository.transaction).not.toHaveBeenCalled();
  });

  it('debe permitir a owner/root (sin restriccion de locales)', async () => {
    tenantRepository.allowedStoreIds.mockResolvedValue(null);

    await expect(useCase.execute('t1', 'u1', dto())).resolves.toMatchObject({ order_number: 124 });
  });

  it('debe permitir al empleado con el local asignado', async () => {
    tenantRepository.allowedStoreIds.mockResolvedValue(['s1']);

    await expect(useCase.execute('t1', 'u1', dto())).resolves.toMatchObject({ order_number: 124 });
  });

  it('debe registrar la orden con created_by, sin origen QR y total calculado con precios de la base', async () => {
    const result: any = await useCase.execute('t1', 'u1', { ...dto(), source_screen_id: 'sc1', total: '1' } as any);

    expect(tx.findProducts).toHaveBeenCalledWith('t1', 's1', ['p1', 'p2']);
    expect(tx.isActiveScreen).not.toHaveBeenCalled();
    expect(tx.nextOrderNumber).toHaveBeenCalledWith('t1');
    expect(tx.insertOrder).toHaveBeenCalledWith('t1', {
      store_id: 's1', order_number: 124, source_screen_id: null, customer_name: 'Ana', note: 'Sin hielo',
      total: '11500.00', payment_method: null, payment_status: 'pendiente', created_by: 'u1',
      delivery_mode: 'en_el_local', table_number: null,
      delivery_address: null, delivery_floor: null, delivery_phone: null, shipping_amount: null,
    });
    expect(tx.insertItems).toHaveBeenCalledWith('t1', 'o1', [
      { line_number: 1, line_type: 'product', parent_line_number: null, group_id: null, group_name: null, option_id: null, product_id: 'p1', product_name: 'Agua 500 ml', unit_price: '1500.00', quantity: 2 },
      { line_number: 2, line_type: 'product', parent_line_number: null, group_id: null, group_name: null, option_id: null, product_id: 'p2', product_name: 'Sándwich', unit_price: '8500.00', quantity: 1 },
    ]);
    expect(result).toMatchObject({
      order_id: 'o1', order_number: 124, status: 'generada', store: { name: 'Palermo', slug: 'palermo' },
      customer_name: 'Ana', note: 'Sin hielo', total: '11500.00', created_at: createdAt,
      payment: { method: null, status: 'pendiente' },
    });
    expect(result).not.toHaveProperty('whatsapp_parts');
  });

  it('debe guardar nombre y nota null si no se envian', async () => {
    await useCase.execute('t1', 'u1', dto({ customer_name: undefined, note: undefined }));

    expect(tx.insertOrder).toHaveBeenCalledWith('t1', expect.objectContaining({ customer_name: null, note: null }));
  });

  it('debe lanzar 409 PRODUCTS_UNAVAILABLE y no guardar nada si un producto no esta disponible o no existe', async () => {
    tx.findProducts.mockResolvedValue([{ ...sandwich, sold_out: true }]);

    const error: any = await useCase.execute('t1', 'u1', dto()).catch((e) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({
      code: 'PRODUCTS_UNAVAILABLE',
      details: [
        { product_id: 'p1', reason: 'not_found' },
        { product_id: 'p2', name: 'Sándwich', reason: 'unavailable' },
      ],
    });
    expect(tx.nextOrderNumber).not.toHaveBeenCalled();
    expect(tx.insertOrder).not.toHaveBeenCalled();
    expect(tx.insertItems).not.toHaveBeenCalled();
  });

  describe('entrega y horario del local', () => {
    afterEach(() => jest.useRealTimers());

    it('el personal puede cargar una orden fuera del horario de atencion', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-08T15:00:00.000Z'));
      orderRepository.findStoreById.mockResolvedValue({
        ...store, opening_hours: [{ days: 31, start: '08:00', end: '12:00' }],
      });

      await expect(useCase.execute('t1', 'u1', {
        store_id: 's1', items: [{ product_id: 'p1', quantity: 1 }],
      })).resolves.toMatchObject({ order_number: 124 });
    });

    it('acepta los mismos campos de entrega y envio que el autopedido', async () => {
      orderRepository.findStoreById.mockResolvedValue({
        ...store, dine_in_enabled: true, delivery_enabled: true, shipping_amount: '250.00',
      });

      const result: any = await useCase.execute('t1', 'u1', {
        store_id: 's1', items: [{ product_id: 'p1', quantity: 2 }],
        delivery_mode: 'envio', delivery_address: 'Av. 1', delivery_phone: '11 2345-6789',
      });

      expect(result).toMatchObject({ delivery_mode: 'envio', shipping_amount: '250.00', total: '3250.00' });
      expect(tx.insertOrder).toHaveBeenCalledWith('t1', expect.objectContaining({
        delivery_mode: 'envio', delivery_address: 'Av. 1', delivery_floor: null, delivery_phone: '11 2345-6789',
        shipping_amount: '250.00', created_by: 'u1',
      }));
    });
  });

  describe('disponibilidad por horario (reloj fijo)', () => {
    afterEach(() => jest.useRealTimers());

    it('debe lanzar 409 out_of_schedule fuera de la franja y no guardar ni consumir numero', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-08T15:00:00.000Z'));
      tx.findProductSlots.mockResolvedValue([{ product_id: 'p1', days: 2, start: '08:00', end: '12:00' }]);

      const error: any = await useCase.execute('t1', 'u1', { store_id: 's1', items: [{ product_id: 'p1', quantity: 1 }] }).catch((e) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toMatchObject({
        code: 'PRODUCTS_UNAVAILABLE',
        details: [{ product_id: 'p1', name: 'Agua 500 ml', reason: 'out_of_schedule' }],
      });
      expect(tx.nextOrderNumber).not.toHaveBeenCalled();
      expect(tx.insertOrder).not.toHaveBeenCalled();
    });

    it('debe registrar dentro de la franja (11:59 local)', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-08T14:59:00.000Z'));
      tx.findProductSlots.mockResolvedValue([{ product_id: 'p1', days: 2, start: '08:00', end: '12:00' }]);

      const result = await useCase.execute('t1', 'u1', { store_id: 's1', items: [{ product_id: 'p1', quantity: 1 }] });

      expect(result).toMatchObject({ order_number: 124 });
      expect(tx.insertOrder).toHaveBeenCalled();
    });
  });
});
