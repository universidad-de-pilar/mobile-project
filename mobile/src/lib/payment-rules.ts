import type { OrderStatus } from '@/components/ui/mostrador/badge';
import { ApiError, type ChargeStatus, type PaymentMethod, type PaymentStatus } from '@/lib/api';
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

const CHARGE_STATUS_LABELS: Record<ChargeStatus, string> = {
  pendiente: 'Pago pendiente',
  pagado: 'Pagado',
  cancelado: 'Pago cancelado',
  vencido: 'Pago vencido',
  fallido: 'Pago fallido',
};

/** Estado del cobro online de Mercado Pago, separado del estado de pago de la orden. */
export const chargeStatusLabel = (status: ChargeStatus | null): string | null =>
  status ? CHARGE_STATUS_LABELS[status] : null;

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
    if (error.code === 'MERCADOPAGO_NOT_CONFIGURED') return 'Mercado Pago no está configurado en el servidor.';
    if (error.code === 'MERCADOPAGO_REQUIRES_CREDENTIALS') return 'Cargá las credenciales de tu cuenta de Mercado Pago para activarlo.';
    if (error.code === 'MP_INVALID_CREDENTIALS') return 'Mercado Pago rechazó el token. Verificá que sea el correcto y esté activo.';
    if (error.code === 'MP_ACCOUNT_ALREADY_LINKED') return 'Esa cuenta de Mercado Pago ya está conectada a otro comercio.';
    if (error.code === 'MERCADOPAGO_UNAVAILABLE') return 'Mercado Pago no está disponible en este momento. Probá más tarde.';
    if (error.code === 'MP_DISCONNECTED') return 'Se perdió la conexión con Mercado Pago. Recargá las credenciales.';
    if (error.code === 'MERCADOPAGO_NOT_CONNECTED') return 'La cuenta de Mercado Pago todavía no está conectada.';
    if (error.status === 403) return 'No tenés permiso para esta acción.';
    if (error.status === 0) return 'No se pudo conectar con el servidor.';
  }
  return fallback;
}

/** Medios de pago: el efectivo elegido difiere del guardado (Mercado Pago se guarda aparte). */
export const paymentMethodsDirty = (cash: boolean, config: { cash: { active: boolean } } | undefined): boolean =>
  config ? cash !== config.cash.active : false;

export type MercadoPagoConnection = 'none' | 'connected' | 'disconnected';

/** Texto del estado de la conexión en Medios de pago. */
export function mercadopagoConnectionMessage(connection: MercadoPagoConnection): string {
  if (connection === 'connected') return 'La cuenta está conectada. Los clientes pueden elegir Mercado Pago.';
  if (connection === 'disconnected') return 'Se perdió la conexión con Mercado Pago. Recargá las credenciales para volver a ofrecerlo.';
  return 'Cargá las credenciales de tu cuenta de Mercado Pago para ofrecerlo en el autopedido.';
}
