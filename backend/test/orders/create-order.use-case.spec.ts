import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CreateOrderUseCase } from 'src/orders/application/create-order.use-case';

describe('CreateOrderUseCase', () => {
  const originalTemplate = process.env.WEB_ORIGIN_TEMPLATE;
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
  const orderRepository = { findStoreBySlug: jest.fn(), transaction: jest.fn((work: any) => work(tx)) };
  const offeredMethods = { execute: jest.fn() };
  const checkout = { execute: jest.fn() };
  const useCase = new CreateOrderUseCase(orderRepository as any, offeredMethods as any, checkout as any);
  const agua = { product_id: 'p1', category_id: 'c1', name: 'Agua 500 ml', price: '1500.00', sold_out: false };
  const sandwich = { product_id: 'p2', category_id: 'c1', name: 'Sándwich', price: '8500.00', sold_out: false };

  afterAll(() => {
    if (originalTemplate === undefined) delete process.env.WEB_ORIGIN_TEMPLATE;
    else process.env.WEB_ORIGIN_TEMPLATE = originalTemplate;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.WEB_ORIGIN_TEMPLATE = 'http://localhost:8081/{slug}';
    orderRepository.findStoreBySlug.mockResolvedValue(store);
    offeredMethods.execute.mockResolvedValue(['cash']);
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
    tx.isActiveScreen.mockResolvedValue(true);
    tx.nextOrderNumber.mockResolvedValue(123);
    tx.insertOrder.mockResolvedValue({ order_id: 'o1', created_at: createdAt });
    tx.insertItems.mockResolvedValue(undefined);
    offeredMethods.execute.mockResolvedValue(['cash']);
    checkout.execute.mockResolvedValue(null);
  });

  const dto = (extra: object = {}) => ({
    items: [{ product_id: 'p1', quantity: 2 }, { product_id: 'p2', quantity: 1 }],
    customer_name: 'Ana', note: 'Sin hielo', source_screen_id: 'sc1', ...extra,
  });

  it('debe lanzar 404 STORE_NOT_FOUND si el local no existe', async () => {
    orderRepository.findStoreBySlug.mockResolvedValue(null);

    const error: any = await useCase.execute('t1', 'nope', dto()).catch((e) => e);

    expect(error).toBeInstanceOf(NotFoundException);
    expect(error.getResponse()).toMatchObject({ code: 'STORE_NOT_FOUND' });
    expect(orderRepository.transaction).not.toHaveBeenCalled();
    expect(offeredMethods.execute).not.toHaveBeenCalled();
  });

  it('debe registrar el pedido recalculando precios y total con los precios de la base', async () => {
    const result = await useCase.execute('t1', 'palermo', { ...dto(), price: '1', total: '1', items: [
      { product_id: 'p1', quantity: 2, price: '1' }, { product_id: 'p2', quantity: 1 },
    ] } as any);

    expect(tx.findProducts).toHaveBeenCalledWith('t1', 's1', ['p1', 'p2']);
    expect(tx.nextOrderNumber).toHaveBeenCalledWith('t1');
    expect(tx.insertOrder).toHaveBeenCalledWith('t1', {
      store_id: 's1', order_number: 123, source_screen_id: 'sc1', customer_name: 'Ana', note: 'Sin hielo',
      total: '11500.00', payment_method: 'cash', payment_status: 'pendiente',
      delivery_mode: 'en_el_local', table_number: null,
      delivery_address: null, delivery_floor: null, delivery_phone: null, shipping_amount: null,
    });
    expect(tx.insertItems).toHaveBeenCalledWith('t1', 'o1', [
      { line_number: 1, line_type: 'product', parent_line_number: null, group_id: null, group_name: null, option_id: null, product_id: 'p1', product_name: 'Agua 500 ml', unit_price: '1500.00', quantity: 2 },
      { line_number: 2, line_type: 'product', parent_line_number: null, group_id: null, group_name: null, option_id: null, product_id: 'p2', product_name: 'Sándwich', unit_price: '8500.00', quantity: 1 },
    ]);
    expect(result).toMatchObject({
      order_id: 'o1', order_number: 123, status: 'generada', store: { name: 'Palermo', slug: 'palermo' },
      customer_name: 'Ana', note: 'Sin hielo', total: '11500.00', created_at: createdAt,
      payment: { method: 'cash', status: 'pendiente' },
    });
    expect(result.items).toEqual([
      { line_number: 1, line_type: 'product', parent_line_number: null, group_id: null, group_name: null, option_id: null, product_id: 'p1', product_name: 'Agua 500 ml', unit_price: '1500.00', quantity: 2, line_total: '3000.00' },
      { line_number: 2, line_type: 'product', parent_line_number: null, group_id: null, group_name: null, option_id: null, product_id: 'p2', product_name: 'Sándwich', unit_price: '8500.00', quantity: 1, line_total: '8500.00' },
    ]);
  });

  it('debe armar el mensaje de whatsapp con las mismas lineas y total guardados', async () => {
    const { whatsapp_parts } = await useCase.execute('t1', 'palermo', dto());

    expect(whatsapp_parts).toHaveLength(1);
    expect(whatsapp_parts[0].text).toBe(
      'Pedido #123\nLocal: Palermo\nCliente: Ana\nNota: Sin hielo\nPago: Efectivo\nModalidad: En el local\n\n2 x Agua 500 ml — $3.000,00\n1 x Sándwich — $8.500,00\n\nTotal: $11.500,00',
    );
    expect(whatsapp_parts[0].url).toMatch(/^https:\/\/wa\.me\/5491112345678\?text=/);
  });

  it('debe registrar las opciones como lineas hijas y mostrarlas indentadas en WhatsApp', async () => {
    tx.findProductOptionGroups.mockResolvedValue([
      { product_id: 'p1', group_id: 'g1', group_name: 'Tamaño', kind: 'variant', selection_type: 'single', min_select: 1, max_select: 1 },
      { product_id: 'p1', group_id: 'g2', group_name: 'Extras', kind: 'modifier', selection_type: 'multiple', min_select: 0, max_select: 2 },
    ]);
    tx.findOptions.mockResolvedValue([
      { option_id: 'o1', group_id: 'g1', name: 'Grande', price_delta: '500.00', is_active: true, max_quantity: 1 },
      { option_id: 'o2', group_id: 'g2', name: 'Sin cebolla', price_delta: '0.00', is_active: true, max_quantity: 1 },
    ]);

    const result = await useCase.execute('t1', 'palermo', {
      items: [{ product_id: 'p1', quantity: 2, options: [{ option_id: 'o1' }, { option_id: 'o2' }] }],
    });

    expect(result.total).toBe('4000.00');
    expect(result.items.map((line: any) => line.line_type)).toEqual(['product', 'option', 'option']);
    expect(result.whatsapp_parts[0].text).toContain(
      '2 x Agua 500 ml — $3.000,00\n  + Grande ×2 — $1.000,00\n  · Sin cebolla — $0,00',
    );
  });

  it('debe usar el unico medio ofrecido si no se envia payment_method', async () => {
    const result = await useCase.execute('t1', 'palermo', dto());

    expect(offeredMethods.execute).toHaveBeenCalledWith('t1');
    expect(result.payment).toEqual({ method: 'cash', status: 'pendiente' });
    expect(tx.insertOrder).toHaveBeenCalledWith('t1', expect.objectContaining({ payment_method: 'cash' }));
  });

  it('debe aceptar el medio ofrecido que envia el cliente', async () => {
    const result = await useCase.execute('t1', 'palermo', dto({ payment_method: 'cash' }));

    expect(result.payment).toEqual({ method: 'cash', status: 'pendiente' });
  });

  it('debe fallar con 400 PAYMENT_METHOD_REQUIRED si se ofrecen varios medios y no se envia ninguno', async () => {
    offeredMethods.execute.mockResolvedValue(['cash', 'mercadopago']);

    const error: any = await useCase.execute('t1', 'palermo', dto()).catch((e) => e);

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({ statusCode: 400, code: 'PAYMENT_METHOD_REQUIRED' });
    expect(orderRepository.transaction).not.toHaveBeenCalled();
  });

  it('debe registrar la orden sin medio y con pago pendiente si no hay medios ofrecidos (P1)', async () => {
    offeredMethods.execute.mockResolvedValue([]);

    const result = await useCase.execute('t1', 'palermo', dto());

    expect(tx.insertOrder).toHaveBeenCalledWith('t1', expect.objectContaining({
      payment_method: null, payment_status: 'pendiente',
    }));
    expect(result.payment).toEqual({ method: null, status: 'pendiente' });
    expect(result.whatsapp_parts[0].text).not.toContain('Pago:');
  });

  it('debe ignorar el payment_method enviado si no hay medios ofrecidos (P1)', async () => {
    offeredMethods.execute.mockResolvedValue([]);

    const result = await useCase.execute('t1', 'palermo', dto({ payment_method: 'mercadopago' }));

    expect(tx.insertOrder).toHaveBeenCalledWith('t1', expect.objectContaining({ payment_method: null }));
    expect(result.payment).toEqual({ method: null, status: 'pendiente' });
  });

  it('debe fallar con 400 PAYMENT_METHOD_NOT_OFFERED si el medio no esta habilitado', async () => {
    const error: any = await useCase.execute('t1', 'palermo', dto({ payment_method: 'mercadopago' })).catch((e) => e);

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      statusCode: 400, code: 'PAYMENT_METHOD_NOT_OFFERED', details: { payment_method: 'mercadopago' },
    });
    expect(orderRepository.transaction).not.toHaveBeenCalled();
  });

  it('debe lanzar 409 PRODUCTS_UNAVAILABLE con details y no guardar nada', async () => {
    tx.findProducts.mockResolvedValue([{ ...sandwich, sold_out: true }]);

    const error: any = await useCase.execute('t1', 'palermo', dto()).catch((e) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({
      statusCode: 409, error: 'Conflict', code: 'PRODUCTS_UNAVAILABLE',
      details: [
        { product_id: 'p1', reason: 'not_found' },
        { product_id: 'p2', name: 'Sándwich', reason: 'unavailable' },
      ],
    });
    expect(error.getResponse().details[0]).not.toHaveProperty('name');
    expect(tx.nextOrderNumber).not.toHaveBeenCalled();
    expect(tx.insertOrder).not.toHaveBeenCalled();
    expect(tx.insertItems).not.toHaveBeenCalled();
  });

  it('debe guardar origen null si la pantalla no es valida y registrar igual', async () => {
    tx.isActiveScreen.mockResolvedValue(false);

    await useCase.execute('t1', 'palermo', dto());

    expect(tx.isActiveScreen).toHaveBeenCalledWith('t1', 's1', 'sc1');
    expect(tx.insertOrder).toHaveBeenCalledWith('t1', expect.objectContaining({ source_screen_id: null }));
  });

  it('debe guardar origen null sin consultar si no se envia source_screen_id', async () => {
    await useCase.execute('t1', 'palermo', dto({ source_screen_id: undefined, customer_name: undefined, note: undefined }));

    expect(tx.isActiveScreen).not.toHaveBeenCalled();
    expect(tx.insertOrder).toHaveBeenCalledWith('t1', expect.objectContaining({ source_screen_id: null, customer_name: null, note: null }));
  });

  it('debe crear el checkout de Mercado Pago y devolver su checkout_url', async () => {
    offeredMethods.execute.mockResolvedValue(['mercadopago']);
    checkout.execute.mockResolvedValue('https://www.mercadopago.com.ar/checkout/v1/redirect?pref=1');

    const result = await useCase.execute('t1', 'palermo', dto({ payment_method: 'mercadopago' }), 'local1');

    expect(checkout.execute).toHaveBeenCalledWith('t1', 'local1', store, expect.objectContaining({
      order_id: 'o1', order_number: 123, total: '11500.00',
    }));
    expect(result).toMatchObject({
      checkout_url: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref=1',
      payment: { method: 'mercadopago', status: 'pendiente' },
    });
  });

  it('debe responder checkout_url null si Mercado Pago no pudo iniciar el cobro', async () => {
    offeredMethods.execute.mockResolvedValue(['mercadopago']);
    checkout.execute.mockResolvedValue(null);

    const result = await useCase.execute('t1', 'palermo', dto({ payment_method: 'mercadopago' }), 'local1');

    expect(result.checkout_url).toBeNull();
    expect(result.payment).toEqual({ method: 'mercadopago', status: 'pendiente' });
  });

  it('no debe crear checkout con efectivo ni sin slug del comercio', async () => {
    const cash = await useCase.execute('t1', 'palermo', dto({ payment_method: 'cash' }), 'local1');
    offeredMethods.execute.mockResolvedValue(['mercadopago']);
    const sinSlug = await useCase.execute('t1', 'palermo', dto({ payment_method: 'mercadopago' }));

    expect(cash.checkout_url).toBeNull();
    expect(sinSlug.checkout_url).toBeNull();
    expect(checkout.execute).not.toHaveBeenCalled();
  });

  it('debe registrar el pedido y devolver whatsapp_parts [] si el local no tiene numero', async () => {
    orderRepository.findStoreBySlug.mockResolvedValue({ ...store, whatsapp_number: null });

    const result = await useCase.execute('t1', 'palermo', dto());

    expect(tx.insertOrder).toHaveBeenCalled();
    expect(result.whatsapp_parts).toEqual([]);
  });

  it('debe devolver tracking_url aun sin WhatsApp y agregarlo a la introduccion', async () => {
    const withWhatsapp = await useCase.execute('t1', 'palermo', dto(), 'local1');
    orderRepository.findStoreBySlug.mockResolvedValue({ ...store, whatsapp_number: null });
    const withoutWhatsapp = await useCase.execute('t1', 'palermo', dto({ payment_method: 'cash' }), 'local1');

    expect(withWhatsapp.tracking_url).toBe('http://localhost:8081/local1/palermo/pedido/o1');
    expect(withoutWhatsapp.tracking_url).toBe('http://localhost:8081/local1/palermo/pedido/o1');
    expect(withoutWhatsapp.whatsapp_parts).toEqual([]);
    expect(withWhatsapp.whatsapp_parts[0].text).toContain(
      '\nSeguimiento: http://localhost:8081/local1/palermo/pedido/o1\n\n2 x Agua 500 ml',
    );
  });

  describe('entrega, envio y horario del local', () => {
    afterEach(() => jest.useRealTimers());

    it('debe rechazar con 409 STORE_CLOSED fuera de horario en el autopedido sin abrir la transaccion', async () => {
      // Martes 2026-12-08 12:00 en Buenos Aires: la franja 08:00-12:00 ya cerro.
      jest.useFakeTimers().setSystemTime(new Date('2026-12-08T15:00:00.000Z'));
      orderRepository.findStoreBySlug.mockResolvedValue({
        ...store, opening_hours: [{ days: 31, start: '08:00', end: '12:00' }],
      });

      const error: any = await useCase.execute('t1', 'palermo', { items: [{ product_id: 'p1', quantity: 1 }] }).catch((e) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toEqual({
        statusCode: 409, message: 'El local está cerrado en este horario', error: 'Conflict', code: 'STORE_CLOSED',
        details: { opens_at: '2026-12-09T11:00:00.000Z' },
      });
      expect(orderRepository.transaction).not.toHaveBeenCalled();
    });

    it('debe inferir retiro cuando el local solo ofrece ese modo', async () => {
      orderRepository.findStoreBySlug.mockResolvedValue({
        ...store, dine_in_enabled: false, pickup_enabled: true, delivery_enabled: false,
      });

      const result: any = await useCase.execute('t1', 'palermo', { items: [{ product_id: 'p1', quantity: 1 }] });

      expect(result.delivery_mode).toBe('retiro');
      expect(result).toMatchObject({ table_number: null, shipping_amount: null, total: '1500.00' });
    });

    it('envio con costo suma el envio, no expone la direccion ni el telefono y cobra el total con MP', async () => {
      orderRepository.findStoreBySlug.mockResolvedValue({
        ...store, dine_in_enabled: true, pickup_enabled: true, delivery_enabled: true, shipping_amount: '500.00',
      });
      offeredMethods.execute.mockResolvedValue(['mercadopago']);
      checkout.execute.mockResolvedValue('https://mp/checkout');

      const result: any = await useCase.execute('t1', 'palermo', {
        items: [{ product_id: 'p1', quantity: 2 }, { product_id: 'p2', quantity: 1 }],
        delivery_mode: 'envio', delivery_address: 'Av. Santa Fe 1234', delivery_floor: 'Piso 3', delivery_phone: '11 2345-6789',
        customer_name: 'Ana', payment_method: 'mercadopago',
      }, 'local1');

      expect(result).toMatchObject({
        delivery_mode: 'envio', table_number: null, shipping_amount: '500.00', total: '12000.00',
      });
      expect(result).not.toHaveProperty('delivery');
      expect(result).not.toHaveProperty('delivery_address');
      expect(result).not.toHaveProperty('delivery_floor');
      expect(result).not.toHaveProperty('delivery_phone');
      expect(tx.insertOrder).toHaveBeenCalledWith('t1', expect.objectContaining({
        delivery_mode: 'envio', delivery_address: 'Av. Santa Fe 1234', delivery_floor: 'Piso 3',
        delivery_phone: '11 2345-6789', shipping_amount: '500.00', total: '12000.00',
      }));
      expect(checkout.execute).toHaveBeenCalledWith('t1', 'local1', expect.anything(), expect.objectContaining({
        total: '12000.00',
      }));
      expect(result.whatsapp_parts[0].text).toBe(
        'Pedido #123\nLocal: Palermo\nCliente: Ana\nPago: Mercado Pago\nModalidad: Envío\nDirección: Av. Santa Fe 1234\n'
        + 'Piso/Referencia: Piso 3\nTeléfono: 11 2345-6789\nSeguimiento: http://localhost:8081/local1/palermo/pedido/o1\n\n'
        + '2 x Agua 500 ml — $3.000,00\n1 x Sándwich — $8.500,00\n\n'
        + 'Productos: $11.500,00\nEnvío: $500,00\nTotal: $12.000,00',
      );
    });

    it('la respuesta publica no expone campos estructurados de direccion ni telefono', async () => {
      orderRepository.findStoreBySlug.mockResolvedValue({
        ...store, delivery_enabled: true, shipping_amount: null,
      });

      const result: any = await useCase.execute('t1', 'palermo', {
        items: [{ product_id: 'p1', quantity: 1 }],
        delivery_mode: 'envio', delivery_address: 'Calle Secreta 123', delivery_phone: '11 7777-8888',
      });

      expect(result).not.toHaveProperty('delivery');
      expect(result).not.toHaveProperty('delivery_address');
      expect(result).not.toHaveProperty('delivery_floor');
      expect(result).not.toHaveProperty('delivery_phone');
      expect(result.whatsapp_parts[0].text).toContain('Dirección: Calle Secreta 123');
    });
  });

  describe('disponibilidad por horario (reloj fijo)', () => {
    afterEach(() => jest.useRealTimers());

    it('debe lanzar 409 out_of_schedule fuera de la franja y no guardar ni consumir numero', async () => {
      // Martes 2026-12-08 12:00 en Buenos Aires (UTC-3): el fin 12:00 es exclusivo.
      jest.useFakeTimers().setSystemTime(new Date('2026-12-08T15:00:00.000Z'));
      tx.findProductSlots.mockResolvedValue([{ product_id: 'p1', days: 2, start: '08:00', end: '12:00' }]);

      const error: any = await useCase.execute('t1', 'palermo', dto({ items: [{ product_id: 'p1', quantity: 1 }] })).catch((e) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toMatchObject({
        code: 'PRODUCTS_UNAVAILABLE',
        details: [{ product_id: 'p1', name: 'Agua 500 ml', reason: 'out_of_schedule' }],
      });
      expect(tx.nextOrderNumber).not.toHaveBeenCalled();
      expect(tx.insertOrder).not.toHaveBeenCalled();
      expect(tx.insertItems).not.toHaveBeenCalled();
    });

    it('debe registrar dentro de la franja (11:59 local)', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-08T14:59:00.000Z'));
      tx.findProductSlots.mockResolvedValue([{ product_id: 'p1', days: 2, start: '08:00', end: '12:00' }]);

      const result = await useCase.execute('t1', 'palermo', dto({ items: [{ product_id: 'p1', quantity: 1 }] }));

      expect(result).toMatchObject({ order_number: 123 });
      expect(tx.insertOrder).toHaveBeenCalled();
    });
  });
});
