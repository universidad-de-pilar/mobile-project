import { ApiError } from './api';
import {
  buildDeliveryPayload,
  catalogChangeBeforeOrder,
  catalogChangeMessage,
  chooseDeliveryMode,
  closedNowMessage,
  deliveryErrorsFromApi,
  deliverySettingsDirty,
  isStoreOpen,
  nextOpeningAt,
  nextOpeningLabel,
  normalizeDeliveryModes,
  normalizeOpeningHours,
  normalizeShippingAmount,
  offeredDeliveryModes,
  openingLabel,
  orderModeLabel,
  orderTotals,
  parseShippingInput,
  resolveDelivery,
  REVALIDATE_ERROR_MESSAGE,
  shippingCents,
  shippingDisplay,
  shippingToInput,
  storeClosedErrorMessage,
  storeClosedNotice,
  totalWithShipping,
  validateDeliveryFields,
  validateStoreDelivery,
  type DeliverySnapshot,
} from './delivery-rules';
import type { AvailabilitySlot } from './availability-rules';

const BA = 'America/Argentina/Buenos_Aires';
const NY = 'America/New_York';
const MON = 1;
const TUE = 2;
const SUN = 64;

const slot = (days: number, start: string, end: string): AvailabilitySlot => ({ days, start, end });
const at = (iso: string) => new Date(iso);

const form = (over: Partial<{ tableNumber: string; address: string; floor: string; phone: string }> = {}) => ({
  tableNumber: '',
  address: '',
  floor: '',
  phone: '',
  ...over,
});

describe('normalización defensiva', () => {
  it('sin modos o con modos inválidos queda solo En el local; conserva el orden del contrato', () => {
    expect(normalizeDeliveryModes(undefined)).toEqual(['en_el_local']);
    expect(normalizeDeliveryModes([])).toEqual(['en_el_local']);
    expect(normalizeDeliveryModes(['otro', 7])).toEqual(['en_el_local']);
    expect(normalizeDeliveryModes(['envio', 'en_el_local', 'envio'])).toEqual(['en_el_local', 'envio']);
    expect(normalizeDeliveryModes(['retiro', 'envio'])).toEqual(['retiro', 'envio']);
  });

  it('el costo de envío solo acepta el formato de dinero; el resto es null', () => {
    expect(normalizeShippingAmount('500.00')).toBe('500.00');
    expect(normalizeShippingAmount('0')).toBe('0');
    expect(normalizeShippingAmount('9999999.99')).toBe('9999999.99');
    for (const bad of ['-1', 'abc', '', '1.234', null, undefined, 500]) {
      expect(normalizeShippingAmount(bad)).toBeNull();
    }
  });

  it('las franjas de atención descartan las inválidas y se ordenan', () => {
    expect(normalizeOpeningHours(undefined)).toEqual([]);
    expect(
      normalizeOpeningHours([
        slot(96, '20:00', '24:00'),
        { days: 0, start: '08:00', end: '12:00' },
        { days: 1, start: '12:00', end: '08:00' },
        'basura',
        slot(31, '08:00', '12:00'),
      ]),
    ).toEqual([slot(31, '08:00', '12:00'), slot(96, '20:00', '24:00')]);
  });

  it('modos ofrecidos: sin datos solo En el local; al menos uno siempre', () => {
    expect(offeredDeliveryModes({})).toEqual(['en_el_local']);
    expect(offeredDeliveryModes({ dine_in_enabled: false, pickup_enabled: false, delivery_enabled: false })).toEqual([
      'en_el_local',
    ]);
    expect(offeredDeliveryModes({ dine_in_enabled: true, pickup_enabled: true, delivery_enabled: true })).toEqual([
      'en_el_local',
      'retiro',
      'envio',
    ]);
    expect(offeredDeliveryModes({ dine_in_enabled: false, pickup_enabled: true, delivery_enabled: true })).toEqual([
      'retiro',
      'envio',
    ]);
  });
});

describe('horario de atención', () => {
  it('sin franjas está siempre abierto', () => {
    expect(isStoreOpen([], at('2026-12-07T10:00:00Z'), BA)).toBe(true);
  });

  it('el borde de inicio es inclusivo y el de fin exclusivo', () => {
    const hours = [slot(31, '08:00', '20:00')];
    expect(isStoreOpen(hours, at('2026-12-07T11:00:00Z'), BA)).toBe(true); // lunes 08:00
    expect(isStoreOpen(hours, at('2026-12-07T10:59:00Z'), BA)).toBe(false); // lunes 07:59
    expect(isStoreOpen(hours, at('2026-12-07T23:00:00Z'), BA)).toBe(false); // lunes 20:00
    expect(isStoreOpen(hours, at('2026-12-07T22:59:00Z'), BA)).toBe(true); // lunes 19:59
  });

  it('las dos filas contiguas de medianoche no cierran a las 00:00', () => {
    const hours = [slot(MON, '20:00', '24:00'), slot(TUE, '00:00', '02:00')];
    expect(isStoreOpen(hours, at('2026-12-08T02:59:00Z'), BA)).toBe(true); // lunes 23:59
    expect(isStoreOpen(hours, at('2026-12-08T03:00:00Z'), BA)).toBe(true); // martes 00:00
    expect(isStoreOpen(hours, at('2026-12-08T04:59:00Z'), BA)).toBe(true); // martes 01:59
    expect(isStoreOpen(hours, at('2026-12-08T05:00:00Z'), BA)).toBe(false); // martes 02:00
  });

  it('próxima apertura: mismo día, día siguiente y vuelta de semana', () => {
    const monday = [slot(MON, '08:00', '12:00')];
    expect(nextOpeningAt(monday, at('2026-12-07T10:00:00Z'), BA)?.toISOString()).toBe('2026-12-07T11:00:00.000Z');
    expect(nextOpeningAt([], at('2026-12-07T10:00:00Z'), BA)).toBeNull();
    // Sábado 13:00 en Buenos Aires; vuelve a abrir lunes 08:00.
    expect(nextOpeningAt(monday, at('2026-12-12T16:00:00Z'), BA)?.toISOString()).toBe('2026-12-14T11:00:00.000Z');
  });

  it('próxima apertura después de las filas de medianoche: reabre el lunes siguiente', () => {
    const hours = [slot(MON, '20:00', '24:00'), slot(TUE, '00:00', '02:00')];
    expect(nextOpeningAt(hours, at('2026-12-08T05:00:00Z'), BA)?.toISOString()).toBe('2026-12-14T23:00:00.000Z');
  });

  it('próxima apertura respeta DST de primavera, el hueco y el retroceso', () => {
    expect(nextOpeningAt([slot(SUN, '03:00', '06:00')], at('2026-03-08T05:00:00Z'), NY)?.toISOString()).toBe(
      '2026-03-08T07:00:00.000Z',
    );
    expect(nextOpeningAt([slot(SUN, '02:30', '06:00')], at('2026-03-08T05:00:00Z'), NY)?.toISOString()).toBe(
      '2026-03-08T07:00:00.000Z',
    );
    const fall = [slot(SUN, '01:30', '03:00')];
    expect(nextOpeningAt(fall, at('2026-11-01T04:30:00Z'), NY)?.toISOString()).toBe('2026-11-01T05:30:00.000Z');
    expect(nextOpeningAt(fall, at('2026-11-01T06:10:00Z'), NY)?.toISOString()).toBe('2026-11-01T06:30:00.000Z');
  });

  it('descarta una apertura en el hueco de DST cuyo fin queda antes de que el reloj la alcance', () => {
    expect(nextOpeningAt([slot(SUN, '02:30', '03:00')], at('2026-03-08T05:00:00Z'), NY)?.toISOString()).toBe(
      '2026-03-15T06:30:00.000Z',
    );
  });

  it('descarta el hueco de DST y busca hasta catorce días cuando el domingo saltado cae a seis días', () => {
    expect(nextOpeningAt([slot(SUN, '02:30', '03:00')], at('2026-03-02T15:00:00Z'), NY)?.toISOString()).toBe(
      '2026-03-15T06:30:00.000Z',
    );
  });

  it('descarta una franja semanal saltada por DST y busca más allá de siete días', () => {
    expect(
      nextOpeningAt([slot(SUN, '00:00', '00:30')], at('2026-09-05T20:00:00Z'), 'America/Santiago')?.toISOString(),
    ).toBe('2026-09-13T03:00:00.000Z');
  });

  it('etiqueta la próxima apertura como hoy, mañana o el día de la semana', () => {
    const now = at('2026-12-07T10:00:00Z'); // lunes 07:00 en Buenos Aires
    expect(openingLabel(at('2026-12-07T11:30:00Z'), now, BA)).toBe('Abre hoy 08:30');
    // Viernes 23:00 en Buenos Aires; abre sábado 08:00.
    expect(openingLabel(at('2026-12-12T11:00:00Z'), at('2026-12-12T02:00:00Z'), BA)).toBe('Abre mañana 08:00');
    // Sábado 13:00; abre lunes 08:00.
    expect(openingLabel(at('2026-12-14T11:00:00Z'), at('2026-12-12T16:00:00Z'), BA)).toBe('Abre el lunes 08:00');
    expect(nextOpeningLabel([slot(MON, '08:00', '12:00')], now, BA)).toBe('Abre hoy 08:00');
  });

  it('incluye la fecha cuando la apertura queda a siete días o más', () => {
    // Lunes 2/3 10:00 en Nueva York; el domingo 8/3 se saltea por DST y abre el domingo 15/3 02:30.
    expect(
      nextOpeningLabel([slot(SUN, '02:30', '03:00')], at('2026-03-02T15:00:00Z'), NY),
    ).toBe('Abre el domingo 15/03 02:30');
    expect(openingLabel(at('2026-03-15T06:30:00Z'), at('2026-03-02T15:00:00Z'), NY)).toBe(
      'Abre el domingo 15/03 02:30',
    );
  });

  it('aviso compacto y motivo de cierre', () => {
    const hours = [slot(MON, '11:30', '15:00')];
    expect(storeClosedNotice(hours, at('2026-12-07T15:00:00Z'), BA)).toBeNull(); // 12:00
    expect(storeClosedNotice(hours, at('2026-12-07T13:00:00Z'), BA)).toBe('Cerrado ahora · Abre hoy 11:30');
    expect(closedNowMessage(hours, at('2026-12-07T13:00:00Z'), BA)).toBe(
      'El local está cerrado ahora. Abre hoy 11:30.',
    );
    expect(storeClosedNotice([slot(0, '08:00', '12:00')], at('2026-12-07T12:00:00Z'), BA)).toBe('Cerrado ahora');
    expect(closedNowMessage([slot(0, '08:00', '12:00')], at('2026-12-07T12:00:00Z'), BA)).toBe(
      'El local está cerrado ahora.',
    );
  });

  it('mensaje del 409 STORE_CLOSED con la próxima apertura del servidor', () => {
    const now = at('2026-12-07T10:00:00Z'); // lunes 07:00 BA
    expect(storeClosedErrorMessage('2026-12-07T11:00:00.000Z', now, BA)).toBe(
      'El local está cerrado en este horario. Abre hoy 08:00.',
    );
    expect(storeClosedErrorMessage(null, now, BA)).toBe('El local está cerrado en este horario.');
    expect(storeClosedErrorMessage('no-es-fecha', now, BA)).toBe('El local está cerrado en este horario.');
  });
});

describe('selector de modalidad', () => {
  it('con un solo modo no hay selector y se usa ese modo', () => {
    expect(chooseDeliveryMode(['retiro'])).toEqual({ mode: 'retiro', error: null });
    expect(chooseDeliveryMode(['envio'], 'retiro')).toEqual({ mode: 'envio', error: null });
  });

  it('con varios modos exige elegir uno ofrecido', () => {
    expect(chooseDeliveryMode(['en_el_local', 'retiro'])).toEqual({
      mode: null,
      error: 'Elegí cómo querés recibir tu pedido',
    });
    expect(chooseDeliveryMode(['en_el_local', 'retiro'], 'envio')).toEqual({
      mode: null,
      error: 'Ese modo de entrega no está disponible en este local.',
    });
    expect(chooseDeliveryMode(['en_el_local', 'retiro'], 'retiro')).toEqual({ mode: 'retiro', error: null });
  });
});

describe('validación y campos de entrega', () => {
  const errorsOf = (mode: Parameters<typeof validateDeliveryFields>[0], values: ReturnType<typeof form>) =>
    validateDeliveryFields(mode, values);

  it('En el local: la mesa es opcional y admite hasta 20 caracteres', () => {
    expect(errorsOf('en_el_local', form())).toEqual({});
    expect(errorsOf('en_el_local', form({ tableNumber: ' 4 ' }))).toEqual({});
    expect(errorsOf('en_el_local', form({ tableNumber: 'x'.repeat(20) }))).toEqual({});
    expect(errorsOf('en_el_local', form({ tableNumber: 'x'.repeat(21) }))).toEqual({
      table_number: 'La mesa admite hasta 20 caracteres.',
    });
  });

  it('Retiro no pide ni valida datos de otros modos', () => {
    expect(errorsOf('retiro', form({ address: '', phone: 'abc' }))).toEqual({});
  });

  it('Envío exige dirección y teléfono, piso opcional y respeta los largos', () => {
    expect(errorsOf('envio', form())).toEqual({
      delivery_address: 'Ingresá la dirección de entrega.',
      delivery_phone: 'Ingresá el teléfono de contacto.',
    });
    expect(errorsOf(null, form())).toEqual({ delivery_mode: 'Elegí cómo querés recibir tu pedido' });
    expect(errorsOf('envio', form({ address: 'x'.repeat(256), floor: 'x'.repeat(101), phone: 'x'.repeat(31) }))).toEqual({
      delivery_address: 'La dirección admite hasta 255 caracteres.',
      delivery_floor: 'El piso o referencia admite hasta 100 caracteres.',
      delivery_phone: 'El teléfono admite hasta 30 caracteres.',
    });
  });

  it('acepta teléfonos locales usuales y rechaza inválidos', () => {
    const valid = ['11 2345-6789', '+54 9 11 2345-6789', '011 2345.6789', '123456', '123456789012345'];
    for (const phone of valid) {
      expect(errorsOf('envio', form({ address: 'Av. Santa Fe 1234', phone }))).toEqual({});
    }
    const invalid = [
      '11 234',
      '12345',
      '1234567890123456',
      'abc12345',
      '++54 11 2345 6789',
      '11 2345 6789 x',
      '(011) 2345.6789',
      '11\t2345-6789',
      '11\u00a02345-6789',
    ];
    for (const phone of invalid) {
      expect(errorsOf('envio', form({ address: 'Av. Santa Fe 1234', phone })).delivery_phone).toBe(
        'Ingresá un teléfono válido, por ejemplo 11 2345-6789.',
      );
    }
  });

  it('arma solo los campos del modo elegido y recorta los textos', () => {
    expect(buildDeliveryPayload('en_el_local', form({ tableNumber: ' 5 ', address: 'x', phone: '123456' }))).toEqual({
      delivery_mode: 'en_el_local',
      table_number: '5',
    });
    expect(buildDeliveryPayload('en_el_local', form({ address: 'x', phone: '123456' }))).toEqual({
      delivery_mode: 'en_el_local',
    });
    expect(buildDeliveryPayload('retiro', form({ tableNumber: '5', address: 'x', phone: '123456' }))).toEqual({
      delivery_mode: 'retiro',
    });
    expect(
      buildDeliveryPayload('envio', form({ address: ' Av. Santa Fe 1234 ', floor: ' 3 B ', phone: ' 11 2345-6789 ' })),
    ).toEqual({
      delivery_mode: 'envio',
      delivery_address: 'Av. Santa Fe 1234',
      delivery_floor: '3 B',
      delivery_phone: '11 2345-6789',
    });
    expect(buildDeliveryPayload('envio', form({ address: 'Av. 1', phone: '123456' }))).toEqual({
      delivery_mode: 'envio',
      delivery_address: 'Av. 1',
      delivery_phone: '123456',
    });
  });

  it('resolveDelivery devuelve errores por campo o el payload completo', () => {
    const missing = resolveDelivery(['en_el_local', 'retiro'], null, form());
    expect(missing).toMatchObject({
      mode: null,
      payload: null,
      error: 'Elegí cómo querés recibir tu pedido',
      fieldErrors: { delivery_mode: 'Elegí cómo querés recibir tu pedido' },
    });
    const invalid = resolveDelivery(['envio'], 'envio', form());
    expect(invalid.payload).toBeNull();
    expect(invalid.mode).toBe('envio');
    expect(invalid.error).toBe('Ingresá la dirección de entrega.');
    expect(invalid.fieldErrors.delivery_phone).toBe('Ingresá el teléfono de contacto.');
    const ok = resolveDelivery(['envio'], 'envio', form({ address: 'Av. 1', phone: '11 2345-6789' }));
    expect(ok).toEqual({
      mode: 'envio',
      error: null,
      fieldErrors: {},
      payload: { delivery_mode: 'envio', delivery_address: 'Av. 1', delivery_phone: '11 2345-6789' },
    });
  });

  it('traduce los detalles del 400 INVALID_DELIVERY por campo', () => {
    const error = new ApiError(400, 'INVALID_DELIVERY', 'x', [], [], [
      { field: 'delivery_address', reason: 'required' },
      { field: 'delivery_phone', reason: 'invalid' },
      { field: 'delivery_floor', reason: 'too_long' },
      { field: 'table_number', reason: 'not_allowed' },
      { field: 'otro', reason: 'invalid' },
    ]);
    expect(deliveryErrorsFromApi(error)).toEqual({
      delivery_address: 'Ingresá la dirección de entrega.',
      delivery_phone: 'Ingresá un teléfono válido, por ejemplo 11 2345-6789.',
      delivery_floor: 'El piso o referencia admite hasta 100 caracteres.',
      table_number: 'Ese dato no corresponde al modo de entrega elegido.',
    });
    const required = new ApiError(400, 'INVALID_DELIVERY', 'x', [], [], [
      { field: 'delivery_phone', reason: 'required' },
      { field: 'delivery_phone', reason: 'too_long' },
    ]);
    expect(deliveryErrorsFromApi(required).delivery_phone).toBe('El teléfono admite hasta 30 caracteres.');
  });
});

describe('envío y totales en centavos', () => {
  it('solo suma en envío y solo si el monto es mayor a 0', () => {
    expect(shippingCents('envio', '500.00')).toBe(50000);
    expect(shippingCents('envio', '0.00')).toBe(0);
    expect(shippingCents('envio', null)).toBe(0);
    expect(shippingCents('en_el_local', '500.00')).toBe(0);
    expect(shippingCents('retiro', '500.00')).toBe(0);
    expect(shippingCents(null, '500.00')).toBe(0);
    expect(shippingCents('envio', 'invalido')).toBe(0);
    expect(totalWithShipping(300000, 'envio', '500.00')).toBe(350000);
    expect(totalWithShipping(300000, 'envio', '0.00')).toBe(300000);
    expect(totalWithShipping(300000, 'envio', null)).toBe(300000);
  });

  it('muestra monto, Envío gratis o a coordinar', () => {
    expect(shippingDisplay('en_el_local', null)).toBeNull();
    expect(shippingDisplay('envio', null)).toEqual({ label: 'El envío se coordina con el local', amount: null });
    expect(shippingDisplay('envio', '0.00')).toEqual({ label: 'Envío gratis', amount: null });
    expect(shippingDisplay('envio', '500.00')).toEqual({ label: 'Envío', amount: '$500' });
    expect(shippingDisplay('envio', '1500.50')).toEqual({ label: 'Envío', amount: '$1.500,50' });
  });

  it('desglosa una orden desde el total con envío incluido', () => {
    expect(orderTotals('3500.00', 'envio', '500.00')).toEqual({
      productsCents: 300000,
      shippingCents: 50000,
      totalCents: 350000,
    });
    expect(orderTotals('3000.00', 'envio', '0.00')).toEqual({
      productsCents: 300000,
      shippingCents: 0,
      totalCents: 300000,
    });
    expect(orderTotals('3000.00', 'envio', null)).toEqual({
      productsCents: 300000,
      shippingCents: 0,
      totalCents: 300000,
    });
    expect(orderTotals('3000.00', 'retiro', '500.00')).toEqual({
      productsCents: 300000,
      shippingCents: 0,
      totalCents: 300000,
    });
    expect(orderTotals('invalido', 'envio', '500.00')).toBeNull();
  });

  it('etiqueta compacta de la modalidad para el listado', () => {
    expect(orderModeLabel({ delivery_mode: 'envio' })).toBe('Envío');
    expect(orderModeLabel({ delivery_mode: 'retiro' })).toBe('Retiro');
    expect(orderModeLabel({ delivery_mode: 'en_el_local', table_number: null })).toBe('En el local');
    expect(orderModeLabel({ delivery_mode: 'en_el_local', table_number: '4' })).toBe('Mesa 4');
    expect(orderModeLabel({ delivery_mode: 'en_el_local', table_number: 'Mesa 5' })).toBe('Mesa 5');
    expect(orderModeLabel({ delivery_mode: null, table_number: null })).toBeNull();
    expect(orderModeLabel({})).toBeNull();
  });
});

describe('verificación del catálogo antes de crear la orden', () => {
  const snapshot = (over: Partial<DeliverySnapshot> = {}): DeliverySnapshot => ({
    delivery_modes: ['en_el_local', 'retiro', 'envio'],
    shipping_amount: '500.00',
    opening_hours: [],
    timezone: BA,
    ...over,
  });
  const check = (over: Partial<Parameters<typeof catalogChangeBeforeOrder>[0]> = {}) =>
    catalogChangeBeforeOrder({
      mode: 'envio',
      shown: snapshot(),
      fresh: snapshot(),
      now: at('2026-12-07T15:00:00Z'),
      ...over,
    });

  it('sin cambios devuelve null', () => {
    expect(check()).toBeNull();
    expect(check({ mode: 'retiro' })).toBeNull();
  });

  it('detecta el costo de envío cambiado solo en envío y comparando centavos', () => {
    expect(check({ fresh: snapshot({ shipping_amount: '800.00' }) })).toBe('shipping_changed');
    expect(check({ fresh: snapshot({ shipping_amount: null }) })).toBe('shipping_changed');
    expect(check({ fresh: snapshot({ shipping_amount: '0.00' }) })).toBe('shipping_changed');
    expect(check({ fresh: snapshot({ shipping_amount: '500' }) })).toBeNull();
    expect(check({ mode: 'en_el_local', fresh: snapshot({ shipping_amount: '800.00' }) })).toBeNull();
  });

  it('detecta la modalidad ya no ofrecida', () => {
    expect(
      check({ fresh: snapshot({ delivery_modes: ['en_el_local', 'retiro'] }) }),
    ).toBe('mode_not_offered');
  });

  it('detecta el local cerrado y prioriza el cierre sobre los cambios de modalidad o envío', () => {
    const closed = snapshot({
      opening_hours: [slot(2, '20:00', '23:00')],
      delivery_modes: ['en_el_local'],
      shipping_amount: '800.00',
    });
    expect(check({ fresh: closed })).toBe('closed');
    expect(check({ fresh: closed, enforceOpeningHours: false })).toBe('mode_not_offered');
  });

  it('arma el mensaje de cada cambio', () => {
    const now = at('2026-12-29T17:00:00Z'); // martes 14:00 BA
    expect(catalogChangeMessage('shipping_changed', snapshot(), now)).toBe(
      'Cambió el costo de envío. Revisá el total y volvé a confirmar.',
    );
    expect(catalogChangeMessage('mode_not_offered', snapshot(), now)).toBe(
      'El local ya no ofrece ese modo de entrega. Elegí otro.',
    );
    expect(
      catalogChangeMessage('closed', snapshot({ opening_hours: [slot(2, '20:00', '23:00')] }), now),
    ).toBe('El local está cerrado en este horario. Abre hoy 20:00.');
    expect(REVALIDATE_ERROR_MESSAGE).toBe(
      'No pudimos verificar el local. Revisá la conexión e intentá nuevamente.',
    );
  });
});

describe('ajustes del local: envío, modos y horario', () => {
  it('interpreta el monto de envío con los formatos de precio', () => {
    expect(parseShippingInput('')).toEqual({ value: null, error: null });
    expect(parseShippingInput('  ')).toEqual({ value: null, error: null });
    expect(parseShippingInput('0')).toEqual({ value: '0.00', error: null });
    expect(parseShippingInput('500')).toEqual({ value: '500.00', error: null });
    expect(parseShippingInput('1500,50')).toEqual({ value: '1500.50', error: null });
    expect(parseShippingInput('8.500')).toEqual({ value: '8500.00', error: null });
    expect(parseShippingInput('abc')).toEqual({
      value: null,
      error: 'Ingresá un monto válido, por ejemplo 500 o 1500,50.',
    });
    expect(shippingToInput(null)).toBe('');
    expect(shippingToInput('500.00')).toBe('500,00');
  });

  const settings = (over: Partial<Parameters<typeof validateStoreDelivery>[0]> = {}) => ({
    dineIn: true,
    pickup: false,
    delivery: false,
    shipping: '',
    openingHours: [] as AvailabilitySlot[],
    ...over,
  });

  it('valida al menos un modo, el monto con envío y las franjas', () => {
    expect(validateStoreDelivery(settings({ dineIn: false })).deliveryError).toBe(
      'El local tiene que ofrecer al menos un modo de entrega.',
    );
    expect(validateStoreDelivery(settings({ delivery: true, shipping: 'abc' })).shippingError).toBe(
      'Ingresá un monto válido, por ejemplo 500 o 1500,50.',
    );
    expect(validateStoreDelivery(settings({ delivery: false, shipping: 'abc' })).shippingError).toBeNull();
    expect(validateStoreDelivery(settings({ delivery: true, shipping: '500,00' }))).toMatchObject({
      deliveryError: null,
      shippingError: null,
      hoursError: null,
      shippingValue: '500.00',
    });
    expect(
      validateStoreDelivery(settings({ openingHours: [slot(31, '08:00', '20:00'), slot(31, '19:00', '22:00')] }))
        .hoursError,
    ).toBe('Hay horarios de atención que se superponen.');
    expect(
      validateStoreDelivery(settings({ openingHours: [slot(31, '20:00', '08:00')] })).hoursError,
    ).toBe('El fin de cada horario debe ser posterior al inicio.');
  });

  it('detecta cambios sin guardar en modos, envío y horarios', () => {
    const store = {
      dine_in_enabled: true,
      pickup_enabled: false,
      delivery_enabled: true,
      shipping_amount: '500.00',
      opening_hours: [slot(31, '08:00', '20:00')],
    };
    const base = settings({ delivery: true, shipping: '500,00', openingHours: [slot(31, '08:00', '20:00')] });
    expect(deliverySettingsDirty(base, store)).toBe(false);
    expect(deliverySettingsDirty(settings({ ...base, shipping: '' }), store)).toBe(true);
    expect(deliverySettingsDirty(settings({ ...base, shipping: '500' }), store)).toBe(false);
    expect(deliverySettingsDirty(settings({ ...base, shipping: 'abc' }), store)).toBe(true);
    expect(deliverySettingsDirty(settings({ ...base, pickup: true }), store)).toBe(true);
    expect(deliverySettingsDirty(settings({ ...base, openingHours: [] }), store)).toBe(true);
    expect(
      deliverySettingsDirty(
        settings({ ...base, openingHours: [slot(31, '08:00', '20:00'), slot(96, '20:00', '24:00')] }),
        { ...store, opening_hours: [slot(96, '20:00', '24:00'), slot(31, '08:00', '20:00')] },
      ),
    ).toBe(false);
    // Con Envío apagado el monto no se envía: no cuenta como cambio.
    expect(
      deliverySettingsDirty(
        settings({ dineIn: true, delivery: false, shipping: '999', openingHours: store.opening_hours }),
        { ...store, delivery_enabled: false },
      ),
    ).toBe(false);
  });
});
