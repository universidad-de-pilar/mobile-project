import type { OrderStatus } from '@/components/ui/mostrador/badge';
import { ApiError } from '@/lib/api-error';
import type { DeliveryMode } from '@/lib/delivery-rules';
import { isTenantSuspended } from '@/lib/tenant-rules';

/** Datos públicos del seguimiento: sin nombre, sin total ni datos de contacto. */
export type TrackingOrder = {
  order_number: number;
  status: OrderStatus;
  delivery_mode: DeliveryMode | null;
  table_number: string | null;
  store: { name: string; slug: string };
  tenant: { name: string };
};

const TRACKING_STATUSES: readonly OrderStatus[] = ['generada', 'en_preparacion', 'lista', 'entregada', 'cancelada'];

/** Normaliza la respuesta pública del seguimiento; null si no trae número o estado reconocible. */
export function normalizeTracking(raw: unknown): TrackingOrder | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const status = obj.status;
  if (typeof obj.order_number !== 'number' || !TRACKING_STATUSES.includes(status as OrderStatus)) return null;
  const mode = obj.delivery_mode;
  const store = (typeof obj.store === 'object' && obj.store !== null ? obj.store : {}) as Record<string, unknown>;
  const tenant = (typeof obj.tenant === 'object' && obj.tenant !== null ? obj.tenant : {}) as Record<string, unknown>;
  const table = typeof obj.table_number === 'string' && obj.table_number.trim() ? obj.table_number : null;
  return {
    order_number: obj.order_number,
    status: status as OrderStatus,
    delivery_mode: mode === 'en_el_local' || mode === 'retiro' || mode === 'envio' ? mode : null,
    table_number: table,
    store: {
      name: typeof store.name === 'string' ? store.name : '',
      slug: typeof store.slug === 'string' ? store.slug : '',
    },
    tenant: { name: typeof tenant.name === 'string' ? tenant.name : '' },
  };
}

export type TrackingStepKey = 'recibido' | 'en_preparacion' | 'listo' | 'entregado';
export type TrackingStep = { key: TrackingStepKey; label: string; state: 'done' | 'current' | 'pending' };

/** El tercer paso cambia de nombre cuando el pedido se envía a domicilio. */
export const trackingReadyLabel = (mode: DeliveryMode | null): string =>
  mode === 'envio' ? 'Listo para enviar' : 'Listo';

export const isTrackingFinal = (status: OrderStatus): boolean => status === 'entregada' || status === 'cancelada';

/** Pasos del stepper; un pedido cancelado no tiene stepper. */
export function trackingSteps(status: OrderStatus, mode: DeliveryMode | null): TrackingStep[] {
  if (status === 'cancelada') return [];
  const labels: [TrackingStepKey, string][] = [
    ['recibido', 'Recibido'],
    ['en_preparacion', 'En preparación'],
    ['listo', trackingReadyLabel(mode)],
    ['entregado', 'Entregado'],
  ];
  const current = { generada: 0, en_preparacion: 1, lista: 2, entregada: 3 }[status];
  return labels.map(([key, label], index) => ({
    key,
    label,
    state: index < current ? 'done' : index === current ? 'current' : 'pending',
  }));
}

export function trackingStatusLabel(status: OrderStatus, mode: DeliveryMode | null): string {
  if (status === 'generada') return 'Recibido';
  if (status === 'en_preparacion') return 'En preparación';
  if (status === 'lista') return trackingReadyLabel(mode);
  if (status === 'entregada') return 'Entregado';
  return 'Cancelado';
}

/** Texto que se anuncia con cortesía al lector de pantalla cuando cambia el estado. */
export function trackingAnnouncement(status: OrderStatus, mode: DeliveryMode | null): string {
  if (status === 'generada') return 'Tu pedido fue recibido.';
  if (status === 'en_preparacion') return 'Tu pedido está en preparación.';
  if (status === 'lista') return mode === 'envio' ? 'Tu pedido está listo para enviar.' : 'Tu pedido está listo.';
  if (status === 'entregada') return 'Tu pedido fue entregado.';
  return 'Tu pedido fue cancelado.';
}

export type TrackingErrorKind = 'not_found' | 'suspended' | 'error';

/** 404 u ORDER_NOT_FOUND: enlace vencido (7 días), inexistente o de otro comercio. */
export function trackingErrorKind(error: unknown): TrackingErrorKind {
  if (error instanceof ApiError) {
    if (error.code === 'ORDER_NOT_FOUND' || error.status === 404) return 'not_found';
    if (isTenantSuspended(error)) return 'suspended';
  }
  return 'error';
}
