import type { OrderStatus } from '@/components/ui/mostrador/badge';
import { nextActions } from '@/lib/admin-order-rules';
import type { PaymentMethod, PaymentStatus } from '@/lib/api';
import { ApiError } from '@/lib/api-error';
import type { DeliveryMode } from '@/lib/delivery-rules';

/** Columnas del tablero: solo estados activos, en el orden en que se atienden. */
export type BoardStatus = 'generada' | 'en_preparacion' | 'lista';

export type BoardItem = {
  line_number: number;
  line_type: 'product' | 'option' | 'combo_child';
  parent_line_number: number | null;
  group_name: string | null;
  product_name: string;
  quantity: number;
};

export type BoardOrder = {
  order_id: string;
  order_number: number;
  store_id: string;
  status: BoardStatus;
  customer_name: string | null;
  note: string | null;
  total: string;
  delivery_mode: DeliveryMode | null;
  table_number: string | null;
  payment: { method: PaymentMethod | null; status: PaymentStatus | null };
  created_at: string;
  status_changed_at: string;
  items: BoardItem[];
};

export type BoardColumn = { key: BoardStatus; title: string; orders: BoardOrder[] };

/** Cocina: desde este ancho (en cualquier plataforma) las tres columnas van lado a lado. */
export const KITCHEN_COLUMNS_MIN = 720;

export const BOARD_COLUMNS: { key: BoardStatus; title: string }[] = [
  { key: 'generada', title: 'Nuevos' },
  { key: 'en_preparacion', title: 'En preparación' },
  { key: 'lista', title: 'Listos' },
];

export const isBoardStatus = (status: unknown): status is BoardStatus =>
  status === 'generada' || status === 'en_preparacion' || status === 'lista';

/** Reparte las órdenes en las tres columnas conservando el orden recibido; ignora estados no activos. */
export function boardColumns(orders: readonly BoardOrder[]): BoardColumn[] {
  return BOARD_COLUMNS.map((column) => ({
    ...column,
    orders: orders.filter((order) => order.status === column.key),
  }));
}

/** Duración en minutos u horas; null si todavía no llegó al minuto. */
function spanText(elapsedMs: number): string | null {
  const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
  if (seconds < 60) return null;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
}

/** Edad para el tablero: "Recién" debajo de un minuto; si no "hace 5 min", "hace 1 h 20 min". */
export function ageText(elapsedMs: number): string {
  const span = spanText(elapsedMs);
  return span ? `hace ${span}` : 'Recién';
}

/** Edad para cocina: igual que `ageText` pero sin "hace" ("32 min", "1 h 10 min"). */
export function shortAgeText(elapsedMs: number): string {
  return spanText(elapsedMs) ?? 'Recién';
}

/** Tiempo transcurrido desde `created_at`; vacío si la fecha no es válida. */
export function elapsedText(createdAt: string, now: Date): string {
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return '';
  return ageText(now.getTime() - created);
}

/** Tiempo transcurrido para cocina (sin "hace" y nunca en segundos). */
export function kitchenElapsedText(createdAt: string, now: Date): string {
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return '';
  return shortAgeText(now.getTime() - created);
}

/** Aviso de datos viejos cuando un sondeo falla con tarjetas ya cargadas. */
export function offlineText(lastSuccessAt: number, now: Date): string {
  const span = spanText(now.getTime() - lastSuccessAt);
  return span ? `Sin conexión · datos de hace ${span}` : 'Sin conexión · datos de hace instantes';
}

/** Única acción que avanza el estado; `Cancelar` se maneja aparte con confirmación en la tarjeta. */
export function boardPrimaryAction(status: OrderStatus): { label: string; to: OrderStatus } | null {
  return nextActions(status).find((action) => action.to !== 'cancelada') ?? null;
}

export type BoardItemRow = {
  line_number: number;
  /** 0 = producto; 1 = opción del producto o hijo de combo; 2 = opción de un hijo de combo. */
  depth: 0 | 1 | 2;
  label: string;
  quantity: number;
};

/** Filas de ítems del tablero (sin precios): mismas reglas de indentación que `orderRows`. */
export function boardItemRows(items: readonly BoardItem[]): BoardItemRow[] {
  const typeByLine = new Map(items.map((line) => [line.line_number, line.line_type]));
  return items.map((line) => {
    const child = line.line_type === 'option' || line.line_type === 'combo_child' || line.parent_line_number != null;
    const depth: 0 | 1 | 2 =
      line.line_type === 'combo_child'
        ? 1
        : child
          ? line.parent_line_number != null && typeByLine.get(line.parent_line_number) === 'combo_child'
            ? 2
            : 1
          : 0;
    return {
      line_number: line.line_number,
      depth,
      label: child && line.group_name ? `${line.group_name}: ${line.product_name}` : line.product_name,
      quantity: line.quantity,
    };
  });
}

export type SoundDecision = { sound: boolean; seen: Set<string> };

/**
 * Decisión de sonido tras una carga exitosa del tablero:
 * - La primera carga (`seen` null) siembra las órdenes vistas y nunca suena.
 * - Solo las órdenes nuevas en estado `generada` suenan; las que otra caja ya movió
 *   a preparación o listo quedan vistas en silencio.
 * - Varias órdenes nuevas en la misma carga suenan una sola vez.
 * - Las órdenes creadas en este dispositivo no suenan.
 * - Tras una falla de red `seen` se conserva, así las nuevas suenan una única vez al volver.
 */
export function newOrdersToSound({
  seen,
  orders,
  ownIds,
}: {
  seen: ReadonlySet<string> | null;
  orders: readonly { order_id: string; status: string }[];
  ownIds: ReadonlySet<string>;
}): SoundDecision {
  const nextSeen = new Set(seen ?? []);
  if (seen === null) {
    for (const order of orders) nextSeen.add(order.order_id);
    return { sound: false, seen: nextSeen };
  }
  let sound = false;
  for (const order of orders) {
    if (!nextSeen.has(order.order_id) && order.status === 'generada' && !ownIds.has(order.order_id)) sound = true;
    nextSeen.add(order.order_id);
  }
  return { sound, seen: nextSeen };
}

export type BoardActionError = { message: string; refetch: boolean };

/** Mensaje por orden y si conviene releer el tablero (409 de estado o pago). */
export function boardActionError(error: unknown): BoardActionError {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_STATUS_TRANSITION') {
      return { message: 'La orden ya cambió de estado. Actualizamos el tablero.', refetch: true };
    }
    if (error.code === 'INVALID_PAYMENT_TRANSITION') {
      return { message: 'El pago ya cambió de estado. Actualizamos el tablero.', refetch: true };
    }
    if (error.status === 403) return { message: 'No tenés permiso para esta acción.', refetch: false };
    if (error.status === 0) return { message: 'No se pudo conectar con el servidor.', refetch: false };
    if (error.status === 409) return { message: 'La orden ya cambió. Actualizamos el tablero.', refetch: true };
  }
  return { message: 'No se pudo actualizar la orden.', refetch: false };
}

export const boardSummary = (count: number): string =>
  count === 1 ? '1 pedido activo' : `${count} pedidos activos`;

export const olderActiveText = (count: number): string =>
  count === 1
    ? 'Hay 1 pedido activo de hace más de 24 horas.'
    : `Hay ${count} pedidos activos de hace más de 24 horas.`;
