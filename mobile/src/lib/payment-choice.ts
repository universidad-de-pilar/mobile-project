import type { PaymentMethod } from '@/lib/api';

export type PaymentChoice = { method: PaymentMethod | null; error: string | null };

const NOT_OFFERED = 'Ese medio de pago no está disponible en este comercio.';

/**
 * Regla del selector del autopedido. Sin medios ofrecidos no hay selector ni
 * `payment_method`: el backend registra la orden con pago pendiente (P1).
 */
export function selectPaymentMethod(
  offered: PaymentMethod[],
  chosen?: PaymentMethod | null,
): PaymentChoice {
  if (offered.length === 0) return { method: null, error: null };
  if (offered.length === 1) return { method: offered[0], error: null };
  if (!chosen) return { method: null, error: 'Elegí un medio de pago' };
  if (!offered.includes(chosen)) return { method: null, error: NOT_OFFERED };
  return { method: chosen, error: null };
}
