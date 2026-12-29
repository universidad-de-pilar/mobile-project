import { BadRequestException, ConflictException } from '@nestjs/common';
import { offeredDeliveryModes, resolveOrderDelivery } from 'src/orders/domain/order-delivery';

const onlyDineIn = { dine_in_enabled: true, pickup_enabled: false, delivery_enabled: false, shipping_amount: null };
const onlyPickup = { dine_in_enabled: false, pickup_enabled: true, delivery_enabled: false, shipping_amount: null };
const withDelivery = { dine_in_enabled: true, pickup_enabled: true, delivery_enabled: true, shipping_amount: '500.00' };

describe('resolveOrderDelivery', () => {
  it('lista los modos ofrecidos en orden fijo y usa solo En el local por defecto', () => {
    expect(offeredDeliveryModes({})).toEqual(['en_el_local']);
    expect(offeredDeliveryModes(withDelivery)).toEqual(['en_el_local', 'retiro', 'envio']);
  });

  it('si el modo falta y el local solo ofrece En el local o Retiro, lo infiere', () => {
    expect(resolveOrderDelivery(onlyDineIn, {})).toMatchObject({ delivery_mode: 'en_el_local' });
    expect(resolveOrderDelivery(onlyPickup, {})).toMatchObject({ delivery_mode: 'retiro' });
  });

  it('si el modo falta y el local ofrece En el local entre varios, elige En el local', () => {
    expect(resolveOrderDelivery(withDelivery, {})).toMatchObject({ delivery_mode: 'en_el_local' });
  });

  it('si el modo falta y no puede inferirse pide el modo con INVALID_DELIVERY', async () => {
    const error: any = (() => {
      try { resolveOrderDelivery({ ...withDelivery, dine_in_enabled: false }, {}); } catch (e) { return e; }
    })();

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toEqual({
      statusCode: 400, message: 'Los datos de entrega no son válidos', error: 'Bad Request', code: 'INVALID_DELIVERY',
      details: [{ field: 'delivery_mode', reason: 'required' }],
    });
  });

  it('rechaza un modo que el local no ofrece con 409 DELIVERY_MODE_NOT_OFFERED', () => {
    let error: any;
    try { resolveOrderDelivery(onlyDineIn, { delivery_mode: 'envio' }); } catch (e) { error = e; }

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({
      statusCode: 409, code: 'DELIVERY_MODE_NOT_OFFERED', details: { delivery_mode: 'envio' },
    });
  });

  it('normaliza espacios, vacios a null y guarda la mesa solo en En el local', () => {
    expect(resolveOrderDelivery(onlyDineIn, { delivery_mode: 'en_el_local', table_number: '  Mesa 5  ' })).toEqual({
      delivery_mode: 'en_el_local', table_number: 'Mesa 5',
      delivery_address: null, delivery_floor: null, delivery_phone: null, shipping_amount: null,
    });
    expect(resolveOrderDelivery(onlyDineIn, { table_number: '   ' })).toMatchObject({ table_number: null });
  });

  it('rechaza datos de envio en modos que no los admiten y mesa fuera de En el local', () => {
    let error: any;
    try {
      resolveOrderDelivery(withDelivery, {
        delivery_mode: 'retiro', table_number: '5', delivery_address: 'Av. 1', delivery_floor: 'Piso 2', delivery_phone: '11 2345-6789',
      });
    } catch (e) { error = e; }

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toEqual({
      statusCode: 400, message: 'Los datos de entrega no son válidos', error: 'Bad Request', code: 'INVALID_DELIVERY',
      details: [
        { field: 'table_number', reason: 'not_allowed' },
        { field: 'delivery_address', reason: 'not_allowed' },
        { field: 'delivery_floor', reason: 'not_allowed' },
        { field: 'delivery_phone', reason: 'not_allowed' },
      ],
    });
  });

  it('envio exige direccion y telefono y admite piso opcional', () => {
    let error: any;
    try { resolveOrderDelivery(withDelivery, { delivery_mode: 'envio' }); } catch (e) { error = e; }

    expect(error.getResponse().details).toEqual([
      { field: 'delivery_address', reason: 'required' },
      { field: 'delivery_phone', reason: 'required' },
    ]);
    expect(resolveOrderDelivery(withDelivery, {
      delivery_mode: 'envio', delivery_address: '  Av. Santa Fe 1234 ', delivery_phone: ' 11 2345-6789 ',
    })).toEqual({
      delivery_mode: 'envio', table_number: null,
      delivery_address: 'Av. Santa Fe 1234', delivery_floor: null, delivery_phone: '11 2345-6789', shipping_amount: '500.00',
    });
    expect(resolveOrderDelivery(withDelivery, {
      delivery_mode: 'envio', delivery_address: 'Av. 1', delivery_floor: ' 3 B ', delivery_phone: '+54 9 11 2345-6789',
    })).toMatchObject({ delivery_floor: '3 B', delivery_phone: '+54 9 11 2345-6789' });
  });

  it('rechaza telefonos invalidos, largos excedidos y no repite los valores en el error', () => {
    let error: any;
    try {
      resolveOrderDelivery(withDelivery, {
        delivery_mode: 'envio', delivery_address: 'x'.repeat(256), delivery_floor: 'p'.repeat(101),
        delivery_phone: 'llamame al 123',
      });
    } catch (e) { error = e; }

    const details = error.getResponse().details;
    expect(details).toEqual([
      { field: 'delivery_address', reason: 'too_long' },
      { field: 'delivery_floor', reason: 'too_long' },
      { field: 'delivery_phone', reason: 'invalid' },
    ]);
    expect(JSON.stringify(error.getResponse())).not.toContain('llamame');

    for (const phone of [
      '12345', 'abc123456', '11 2345 6789 ext 1', '+11 2345 6789012345',
      '11\t2345-6789', '11\n2345-6789', '11\r2345-6789', '11\u00a02345-6789',
    ]) {
      let phoneError: any;
      try { resolveOrderDelivery(withDelivery, { delivery_mode: 'envio', delivery_address: 'Av. 1', delivery_phone: phone }); }
      catch (e) { phoneError = e; }
      expect(phoneError.getResponse().details).toContainEqual({ field: 'delivery_phone', reason: 'invalid' });
    }
  });

  it('el costo de envio se guarda como snapshot solo en envio; 0 y null se conservan', () => {
    const base = { delivery_mode: 'envio' as const, delivery_address: 'Av. 1', delivery_phone: '11 2345-6789' };

    expect(resolveOrderDelivery({ ...withDelivery, shipping_amount: '0.00' }, base).shipping_amount).toBe('0.00');
    expect(resolveOrderDelivery({ ...withDelivery, shipping_amount: null }, base).shipping_amount).toBeNull();
    expect(resolveOrderDelivery(withDelivery, { delivery_mode: 'retiro' }).shipping_amount).toBeNull();
    expect(resolveOrderDelivery(withDelivery, { delivery_mode: 'en_el_local', table_number: '1' }).shipping_amount).toBeNull();
  });
});
