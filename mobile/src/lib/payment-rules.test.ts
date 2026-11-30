import { ApiError } from './api';
import {
  cancelConfirmText,
  paymentActions,
  paymentErrorMessage,
  paymentMethodLabel,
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
});
