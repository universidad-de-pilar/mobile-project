import type { OrderStatus } from '@/components/ui/mostrador/badge';
import { ApiError, type PaymentMethod, type PaymentStatus } from '@/lib/api';
import { formatPrice } from '@/lib/format-price';

/** Etiqueta del medio; `sin_definir` es el alta del backoffice con el pago todavía sin cobrar. */
export const paymentMethodLabel = (method: PaymentMethod | 'sin_definir' | null): string | null => {
  if (method === 'cash') return 'Efectivo';
  if (method === 'mercadopago') return 'Mercado Pago';
  if (method === 'sin_definir') return 'Sin cobrar';
  return null;
};

const STATUS_LABELS: Record<PaymentStatus, string> = {
  pendiente: 'Pago pendiente',
  confirmado: 'Cobrado',
  a_reembolsar: 'A reembolsar',
  reembolsado: 'Reembolsado',
};

/** `null` en órdenes anteriores a la funcionalidad: no hay estado de pago para mostrar. */
export const paymentStatusLabel = (status: PaymentStatus | null): string | null =>
  status ? STATUS_LABELS[status] : null;

export type PaymentAction = { key: 'cash' | 'refund'; label: string };

/**
 * Acciones de cobro del listado. Una orden cancelada no se puede cobrar aunque el
 * pago haya quedado pendiente (el backend responde 409); el reembolso sí sigue.
 */
export function paymentActions(status: PaymentStatus | null, orderStatus: OrderStatus): PaymentAction[] {
  if (status === 'pendiente' && orderStatus !== 'cancelada') {
    return [{ key: 'cash', label: 'Cobrado en efectivo' }];
  }
  if (status === 'a_reembolsar') return [{ key: 'refund', label: 'Reembolsado' }];
  return [];
}

/** Confirmación del cancelar: si el pago estaba confirmado, avisa cuánto hay que devolver. */
export function cancelConfirmText(total: string, status: PaymentStatus | null): string {
  return status === 'confirmado'
    ? `¿Cancelar esta orden? Vas a tener que devolver ${formatPrice(total)}. No se puede deshacer.`
    : '¿Cancelar esta orden? No se puede deshacer.';
}

export function paymentErrorMessage(error: unknown, fallback = 'No se pudo actualizar el pago.'): string {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_PAYMENT_TRANSITION') return 'El pago ya cambió de estado. Actualizamos la orden.';
    if (error.code === 'AT_LEAST_ONE_PAYMENT_METHOD') return 'Tiene que quedar al menos un medio de pago activo.';
    if (error.code === 'PAYMENT_METHOD_REQUIRED') return 'Elegí un medio de pago para el pedido.';
    if (error.code === 'PAYMENT_METHOD_NOT_OFFERED') return 'Ese medio de pago no está disponible en este comercio.';
    if (error.status === 403) return 'No tenés permiso para esta acción.';
    if (error.status === 0) return 'No se pudo conectar con el servidor.';
  }
  return fallback;
}
