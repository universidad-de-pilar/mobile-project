import { ApiError } from './api-error';
import {
  isTrackingFinal,
  normalizeTracking,
  trackingAnnouncement,
  trackingErrorKind,
  trackingReadyLabel,
  trackingStatusLabel,
  trackingSteps,
} from './tracking-rules';

describe('normalizeTracking', () => {
  it('keeps the public fields and tolerates unknown mode and table values', () => {
    expect(
      normalizeTracking({
        order_number: 12,
        status: 'lista',
        delivery_mode: 'envio',
        table_number: '  ',
        store: { name: 'Palermo', slug: 'palermo' },
        tenant: { name: 'Café Mostrador' },
        customer_name: 'Ana',
        total: '3500.00',
      }),
    ).toEqual({
      order_number: 12,
      status: 'lista',
      delivery_mode: 'envio',
      table_number: null,
      store: { name: 'Palermo', slug: 'palermo' },
      tenant: { name: 'Café Mostrador' },
    });
    expect(
      normalizeTracking({ order_number: 1, status: 'cancelada', delivery_mode: 'otro', table_number: '4' }),
    ).toMatchObject({ status: 'cancelada', delivery_mode: null, table_number: '4', store: { name: '', slug: '' }, tenant: { name: '' } });
  });

  it('rejects payloads without a number or with an unknown status', () => {
    expect(normalizeTracking(null)).toBeNull();
    expect(normalizeTracking({ status: 'lista' })).toBeNull();
    expect(normalizeTracking({ order_number: 1, status: 'desconocido' })).toBeNull();
  });
});

describe('trackingSteps', () => {
  it('marks previous steps done, the current one current and the rest pending', () => {
    expect(trackingSteps('en_preparacion', 'en_el_local')).toEqual([
      { key: 'recibido', label: 'Recibido', state: 'done' },
      { key: 'en_preparacion', label: 'En preparación', state: 'current' },
      { key: 'listo', label: 'Listo', state: 'pending' },
      { key: 'entregado', label: 'Entregado', state: 'pending' },
    ]);
    expect(trackingSteps('generada', null)[0].state).toBe('current');
    expect(trackingSteps('entregada', 'retiro').map((s) => s.state)).toEqual(['done', 'done', 'done', 'current']);
  });

  it('uses "Listo para enviar" for envio orders only', () => {
    expect(trackingReadyLabel('envio')).toBe('Listo para enviar');
    expect(trackingReadyLabel('retiro')).toBe('Listo');
    expect(trackingSteps('lista', 'envio')[2].label).toBe('Listo para enviar');
    expect(trackingSteps('lista', 'en_el_local')[2].label).toBe('Listo');
  });

  it('has no stepper for cancelled orders', () => {
    expect(trackingSteps('cancelada', 'envio')).toEqual([]);
  });
});

describe('trackingStatusLabel and announcement', () => {
  it('maps every status and adjusts ready wording for envio', () => {
    expect(trackingStatusLabel('generada', null)).toBe('Recibido');
    expect(trackingStatusLabel('en_preparacion', 'envio')).toBe('En preparación');
    expect(trackingStatusLabel('lista', 'envio')).toBe('Listo para enviar');
    expect(trackingStatusLabel('lista', 'retiro')).toBe('Listo');
    expect(trackingStatusLabel('entregada', 'envio')).toBe('Entregado');
    expect(trackingStatusLabel('cancelada', null)).toBe('Cancelado');
    expect(trackingAnnouncement('lista', 'envio')).toBe('Tu pedido está listo para enviar.');
    expect(trackingAnnouncement('lista', 'en_el_local')).toBe('Tu pedido está listo.');
    expect(trackingAnnouncement('cancelada', null)).toBe('Tu pedido fue cancelado.');
    expect(trackingAnnouncement('generada', null)).toBe('Tu pedido fue recibido.');
    expect(trackingAnnouncement('en_preparacion', null)).toBe('Tu pedido está en preparación.');
    expect(trackingAnnouncement('entregada', null)).toBe('Tu pedido fue entregado.');
  });
});

describe('isTrackingFinal', () => {
  it('only delivered and cancelled are final', () => {
    expect(['generada', 'en_preparacion', 'lista'].map((s) => isTrackingFinal(s as never))).toEqual([false, false, false]);
    expect(isTrackingFinal('entregada')).toBe(true);
    expect(isTrackingFinal('cancelada')).toBe(true);
  });
});

describe('trackingErrorKind', () => {
  it('separates 404, 503 TENANT_SUSPENDED and other errors', () => {
    expect(trackingErrorKind(new ApiError(404, 'ORDER_NOT_FOUND', 'x'))).toBe('not_found');
    expect(trackingErrorKind(new ApiError(404, null, 'x'))).toBe('not_found');
    expect(trackingErrorKind(new ApiError(503, 'TENANT_SUSPENDED', 'x'))).toBe('suspended');
    expect(trackingErrorKind(new ApiError(503, 'OTRO', 'x'))).toBe('error');
    expect(trackingErrorKind(new ApiError(500, null, 'x'))).toBe('error');
    expect(trackingErrorKind(new ApiError(0, null, 'x'))).toBe('error');
    expect(trackingErrorKind(new Error('x'))).toBe('error');
  });
});
