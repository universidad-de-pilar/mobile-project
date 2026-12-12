import { ApiError } from './api';
import {
  cancelConfirmText,
  chargeStatusLabel,
  mercadopagoConnectionMessage,
  paymentActions,
  paymentErrorMessage,
  paymentMethodLabel,
  paymentMethodsDirty,
  paymentStatusLabel,
} from './payment-rules';

describe('paymentMethodLabel', () => {
  it('names the two methods, the backoffice placeholder and null', () => {
    expect(paymentMethodLabel('cash')).toBe('Efectivo');
    expect(paymentMethodLabel('mercadopago')).toBe('Mercado Pago');
    expect(paymentMethodLabel('sin_definir')).toBe('Sin cobrar');
    expect(paymentMethodLabel(null)).toBeNull();
  });
});

describe('paymentStatusLabel', () => {
  it('translates every status', () => {
    expect(paymentStatusLabel('pendiente')).toBe('Pago pendiente');
    expect(paymentStatusLabel('confirmado')).toBe('Cobrado');
    expect(paymentStatusLabel('a_reembolsar')).toBe('A reembolsar');
    expect(paymentStatusLabel('reembolsado')).toBe('Reembolsado');
  });

  it('has no label for orders without payment status', () => {
    expect(paymentStatusLabel(null)).toBeNull();
  });
});

describe('chargeStatusLabel', () => {
  it('translates the Mercado Pago charge states', () => {
    expect(chargeStatusLabel('pendiente')).toBe('Pago pendiente');
    expect(chargeStatusLabel('pagado')).toBe('Pagado');
    expect(chargeStatusLabel('cancelado')).toBe('Pago cancelado');
    expect(chargeStatusLabel('vencido')).toBe('Pago vencido');
    expect(chargeStatusLabel('fallido')).toBe('Pago fallido');
  });

  it('has no label when the order has no charge', () => {
    expect(chargeStatusLabel(null)).toBeNull();
  });
});

describe('paymentActions', () => {
  it('collects cash while the order is open and marks the refund when owed', () => {
    expect(paymentActions('pendiente', 'generada')).toEqual([{ key: 'cash', label: 'Cobrado en efectivo' }]);
    expect(paymentActions('a_reembolsar', 'cancelada')).toEqual([{ key: 'refund', label: 'Reembolsado' }]);
  });

  it('does not offer cash on a cancelled order, even with the payment pending', () => {
    expect(paymentActions('pendiente', 'cancelada')).toEqual([]);
    expect(paymentActions('a_reembolsar', 'cancelada').map((a) => a.key)).toEqual(['refund']);
  });

  it('has no actions once paid, refunded or without payment status', () => {
    expect(paymentActions('confirmado', 'generada')).toEqual([]);
    expect(paymentActions('reembolsado', 'cancelada')).toEqual([]);
    expect(paymentActions(null, 'cancelada')).toEqual([]);
  });
});

describe('cancelConfirmText', () => {
  it('warns how much has to be returned when the payment is confirmed', () => {
    expect(cancelConfirmText('1250.50', 'confirmado')).toBe(
      '¿Cancelar esta orden? Vas a tener que devolver $1.250,50. No se puede deshacer.',
    );
  });

  it('keeps the plain confirmation when there is nothing to refund', () => {
    expect(cancelConfirmText('1250.50', 'pendiente')).toBe('¿Cancelar esta orden? No se puede deshacer.');
    expect(cancelConfirmText('1250.50', 'a_reembolsar')).toBe('¿Cancelar esta orden? No se puede deshacer.');
    expect(cancelConfirmText('1250.50', null)).toBe('¿Cancelar esta orden? No se puede deshacer.');
  });
});

describe('paymentErrorMessage', () => {
  it('explains payment transitions and the method rules', () => {
    expect(paymentErrorMessage(new ApiError(409, 'INVALID_PAYMENT_TRANSITION', 'x'))).toBe(
      'El pago ya cambió de estado. Actualizamos la orden.',
    );
    expect(paymentErrorMessage(new ApiError(409, 'AT_LEAST_ONE_PAYMENT_METHOD', 'x'))).toBe(
      'Tiene que quedar al menos un medio de pago activo.',
    );
    expect(paymentErrorMessage(new ApiError(400, 'PAYMENT_METHOD_REQUIRED', 'x'))).toBe(
      'Elegí un medio de pago para el pedido.',
    );
    expect(paymentErrorMessage(new ApiError(400, 'PAYMENT_METHOD_NOT_OFFERED', 'x'))).toBe(
      'Ese medio de pago no está disponible en este comercio.',
    );
  });

  it('explains permission, connection and unknown errors', () => {
    expect(paymentErrorMessage(new ApiError(403, null, 'x'))).toBe('No tenés permiso para esta acción.');
    expect(paymentErrorMessage(new ApiError(0, null, 'x'))).toBe('No se pudo conectar con el servidor.');
    expect(paymentErrorMessage(new ApiError(500, null, 'x'))).toBe('No se pudo actualizar el pago.');
    expect(paymentErrorMessage(new Error('x'), 'No se pudieron guardar los medios de pago.')).toBe(
      'No se pudieron guardar los medios de pago.',
    );
  });

  it('explains the Mercado Pago connection errors', () => {
    expect(paymentErrorMessage(new ApiError(503, 'MERCADOPAGO_NOT_CONFIGURED', 'x'))).toBe(
      'Mercado Pago no está configurado en el servidor.',
    );
    expect(paymentErrorMessage(new ApiError(400, 'MERCADOPAGO_REQUIRES_CREDENTIALS', 'x'))).toBe(
      'Cargá las credenciales de tu cuenta de Mercado Pago para activarlo.',
    );
    expect(paymentErrorMessage(new ApiError(409, 'MP_ACCOUNT_ALREADY_LINKED', 'x'))).toBe(
      'Esa cuenta de Mercado Pago ya está conectada a otro comercio.',
    );
    expect(paymentErrorMessage(new ApiError(400, 'MP_INVALID_CREDENTIALS', 'x'))).toBe(
      'Mercado Pago rechazó el token. Verificá que sea el correcto y esté activo.',
    );
    expect(paymentErrorMessage(new ApiError(502, 'MERCADOPAGO_UNAVAILABLE', 'x'))).toBe(
      'Mercado Pago no está disponible en este momento. Probá más tarde.',
    );
    expect(paymentErrorMessage(new ApiError(409, 'MP_DISCONNECTED', 'x'))).toBe(
      'Se perdió la conexión con Mercado Pago. Recargá las credenciales.',
    );
    expect(paymentErrorMessage(new ApiError(409, 'MERCADOPAGO_NOT_CONNECTED', 'x'))).toBe(
      'La cuenta de Mercado Pago todavía no está conectada.',
    );
  });
});

describe('mercadopagoConnectionMessage', () => {
  it('describes the three connection states', () => {
    expect(mercadopagoConnectionMessage('connected')).toBe(
      'La cuenta está conectada. Los clientes pueden elegir Mercado Pago.',
    );
    expect(mercadopagoConnectionMessage('disconnected')).toBe(
      'Se perdió la conexión con Mercado Pago. Recargá las credenciales para volver a ofrecerlo.',
    );
    expect(mercadopagoConnectionMessage('none')).toBe(
      'Cargá las credenciales de tu cuenta de Mercado Pago para ofrecerlo en el autopedido.',
    );
  });
});

describe('paymentMethodsDirty', () => {
  it('is clean while cash matches the saved config', () => {
    expect(paymentMethodsDirty(true, { cash: { active: true } })).toBe(false);
    expect(paymentMethodsDirty(true, undefined)).toBe(false);
  });

  it('detects a cash toggle that was not saved', () => {
    expect(paymentMethodsDirty(false, { cash: { active: true } })).toBe(true);
  });
});