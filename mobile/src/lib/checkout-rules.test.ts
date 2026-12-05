import { nextDonePaymentUi, shouldRedirectToCheckout, shouldStopPaymentPolling } from './checkout-rules';

const order = (method: 'cash' | 'mercadopago' | null, checkout_url: string | null) => ({
  payment: { method, status: 'pendiente' as const },
  checkout_url,
});

describe('shouldRedirectToCheckout', () => {
  it('redirects when Mercado Pago returned a checkout URL', () => {
    expect(shouldRedirectToCheckout(order('mercadopago', 'https://mp/checkout'))).toBe(true);
  });

  it('does not redirect for cash, a missing URL or an empty URL', () => {
    expect(shouldRedirectToCheckout(order('cash', 'https://mp/checkout'))).toBe(false);
    expect(shouldRedirectToCheckout(order('mercadopago', null))).toBe(false);
    expect(shouldRedirectToCheckout(order('mercadopago', ''))).toBe(false);
    expect(shouldRedirectToCheckout(order(null, null))).toBe(false);
  });
});

describe('nextDonePaymentUi', () => {
  it('shows the wait while the payment is pending', () => {
    expect(nextDonePaymentUi('pendiente', 'pendiente')).toEqual({
      tone: 'pending',
      title: 'Pago pendiente',
      hint: 'Si ya pagaste, esperá unos segundos.',
    });
  });

  it('shows the paid, refund and refunded states', () => {
    expect(nextDonePaymentUi('confirmado', 'pagado')).toEqual({ tone: 'confirmed', title: 'Cobrado', hint: null });
    expect(nextDonePaymentUi('a_reembolsar', 'pagado')).toEqual({
      tone: 'confirmed',
      title: 'A reembolsar',
      hint: 'El local te va a devolver el pago.',
    });
    expect(nextDonePaymentUi('reembolsado', 'pagado')).toEqual({ tone: 'confirmed', title: 'Reembolsado', hint: null });
  });

  it.each(['vencido', 'cancelado', 'fallido'] as const)('warns that the payment did not complete (%s)', (charge) => {
    expect(nextDonePaymentUi('pendiente', charge)).toEqual({
      tone: 'failed',
      title: 'El pago no se completó',
      hint: 'Podés pagar en el local.',
    });
  });

  it('has nothing to show for orders without payment', () => {
    expect(nextDonePaymentUi(null, null)).toBeNull();
  });
});

describe('shouldStopPaymentPolling', () => {
  it('stops when the payment or the charge reached a terminal state', () => {
    expect(shouldStopPaymentPolling('confirmado', 'pagado')).toBe(true);
    expect(shouldStopPaymentPolling('a_reembolsar', 'pagado')).toBe(true);
    expect(shouldStopPaymentPolling('reembolsado', 'pagado')).toBe(true);
    expect(shouldStopPaymentPolling('pendiente', 'vencido')).toBe(true);
    expect(shouldStopPaymentPolling('pendiente', 'cancelado')).toBe(true);
    expect(shouldStopPaymentPolling('pendiente', 'fallido')).toBe(true);
  });

  it('keeps polling while the payment and the charge are pending', () => {
    expect(shouldStopPaymentPolling('pendiente', 'pendiente')).toBe(false);
    expect(shouldStopPaymentPolling(null, null)).toBe(false);
  });
});
