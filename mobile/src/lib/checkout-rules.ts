import type { ChargeStatus, OrderResponse, PaymentStatus } from '@/lib/api';

/** El checkout online solo se abre en web y cuando Mercado Pago devolvió la URL (E3-4/E3-5). */
export function shouldRedirectToCheckout(
  order: Pick<OrderResponse, 'payment' | 'checkout_url'>,
): order is Pick<OrderResponse, 'payment' | 'checkout_url'> & { checkout_url: string } {
  return order.payment.method === 'mercadopago' && typeof order.checkout_url === 'string' && order.checkout_url.length > 0;
}

export type DonePaymentTone = 'pending' | 'confirmed' | 'failed';

export type DonePaymentUi = {
  tone: DonePaymentTone;
  title: string;
  hint: string | null;
};

const TERMINAL_PAYMENT: PaymentStatus[] = ['confirmado', 'a_reembolsar', 'reembolsado'];
const TERMINAL_CHARGE: ChargeStatus[] = ['pagado', 'cancelado', 'vencido', 'fallido'];

/** Estado que muestra `done` al volver del checkout; `null` si la orden no tiene pago. */
export function nextDonePaymentUi(status: PaymentStatus | null, chargeStatus: ChargeStatus | null): DonePaymentUi | null {
  if (status === null && chargeStatus === null) return null;
  if (status === 'confirmado') return { tone: 'confirmed', title: 'Cobrado', hint: null };
  if (status === 'a_reembolsar') {
    return { tone: 'confirmed', title: 'A reembolsar', hint: 'El local te va a devolver el pago.' };
  }
  if (status === 'reembolsado') return { tone: 'confirmed', title: 'Reembolsado', hint: null };
  if (chargeStatus === 'vencido' || chargeStatus === 'cancelado' || chargeStatus === 'fallido') {
    return { tone: 'failed', title: 'El pago no se completó', hint: 'Podés pagar en el local.' };
  }
  return { tone: 'pending', title: 'Pago pendiente', hint: 'Si ya pagaste, esperá unos segundos.' };
}

/** El polling de `done` corta al confirmarse el pago o al quedar el cobro en un estado terminal. */
export function shouldStopPaymentPolling(status: PaymentStatus | null, chargeStatus: ChargeStatus | null): boolean {
  return (status !== null && TERMINAL_PAYMENT.includes(status))
    || (chargeStatus !== null && TERMINAL_CHARGE.includes(chargeStatus));
}
