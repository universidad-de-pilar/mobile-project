import { ApiError } from '@/lib/api';
import {
  isAvailableAtLocalParts,
  toLocalDate,
  toLocalParts,
  type AvailabilitySlot,
} from '@/lib/availability-rules';
import { comboErrorMessage } from '@/lib/combo-rules';
import { formatCents } from '@/lib/format-price';
import { invalidOptionsMessage } from '@/lib/option-rules';
import { paymentErrorMessage } from '@/lib/payment-rules';
import { effectivePriceAmount, type ConditionalPrice } from '@/lib/price-rules';
import type { OrderStatus } from '@/components/ui/mostrador/badge';

/** Local calendar day as the ISO instants the API expects (`from` inclusive, `to` exclusive). */
export function todayRange(now: Date): { from: string; to: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  // Date(y, m, d + 1) instead of +24h so a DST change does not shift the end of the day.
  return { from: new Date(y, m, d).toISOString(), to: new Date(y, m, d + 1).toISOString() };
}

const CANCEL = { label: 'Cancelar', to: 'cancelada' } as const;

const NEXT: Record<OrderStatus, { label: string; to: OrderStatus }[]> = {
  generada: [{ label: 'Empezar preparación', to: 'en_preparacion' }, CANCEL],
  en_preparacion: [{ label: 'Marcar lista', to: 'lista' }, CANCEL],
  lista: [{ label: 'Marcar entregada', to: 'entregada' }, CANCEL],
  entregada: [],
  cancelada: [],
};

export const nextActions = (status: OrderStatus) => NEXT[status];

/** `QR` means the order came from a screen's QR (`source_screen` set). */
export function orderSummary(o: { customer_name: string | null; items_count: number; source_screen: unknown }): string {
  const items = `${o.items_count} ${o.items_count === 1 ? 'ítem' : 'ítems'}`;
  return [o.customer_name || 'Sin nombre', items, ...(o.source_screen ? ['QR'] : [])].join(' · ');
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Hora local de la orden; si no es del día de `now`, antepone dd/mm. */
export function orderTime(createdAt: string, now: Date): string {
  const d = new Date(createdAt);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return sameDay ? time : `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${time}`;
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

type Orderable = { name: string; sold_out?: boolean };
type Schedulable = { sold_out?: boolean; category_id?: string; slots?: AvailabilitySlot[] };

/** Zona y reloj con los que el backoffice evalúa la disponibilidad efectiva. */
export type AvailabilityContext = {
  categories: { category_id: string; slots?: AvailabilitySlot[] }[];
  timeZone: string;
  now: Date;
};

/** Producto pedible con su nombre ya normalizado (se calcula una vez por carga del catálogo). */
export type OrderableEntry<T> = { product: T; folded: string };
export type OrderableCatalog<T> = OrderableEntry<T>[];

/**
 * Evaluador de disponibilidad efectiva para un lote: calcula las partes locales
 * (Intl) una sola vez y las reutiliza por producto. F4: el "toggle manual" es el
 * agotado del local (`sold_out`).
 */
export function createAvailabilityCheck({ categories, timeZone, now }: AvailabilityContext) {
  const parts = toLocalParts(now, timeZone);
  const slotsByCategory = new Map(categories.map((c) => [c.category_id, c.slots ?? []]));
  return (product: Schedulable): boolean =>
    isAvailableAtLocalParts(
      {
        is_available: !product.sold_out,
        categorySlots: (product.category_id ? slotsByCategory.get(product.category_id) : undefined) ?? [],
        productSlots: product.slots ?? [],
      },
      parts,
    );
}

/** Conveniencia para un producto suelto; en lotes usá `createAvailabilityCheck`. */
export function isProductOrderable(product: Schedulable, context: AvailabilityContext): boolean {
  return createAvailabilityCheck(context)(product);
}

/** Zona y reloj con los que el backoffice evalúa el precio vigente (el servidor recalcula igual). */
export type PriceContext = { timeZone: string; now: Date };

type Priced = { price: string; prices?: ConditionalPrice[] };

/**
 * Evaluador del precio vigente para un lote: fecha y hora locales (Intl) una sola vez,
 * y por producto el condicionado que aplica o el base.
 */
export function createPriceCheck({ timeZone, now }: PriceContext) {
  const date = toLocalDate(now, timeZone);
  const { dayBit, time } = toLocalParts(now, timeZone);
  return (product: Priced): string =>
    effectivePriceAmount(product.price, product.prices ?? [], date, dayBit, time);
}

/** Conveniencia para un producto suelto; en lotes usá `createPriceCheck`. */
export function activePrice(product: Priced, context: PriceContext): string {
  return createPriceCheck(context)(product);
}

const orderableEntries = <T extends Orderable>(products: T[]): OrderableCatalog<T> =>
  products.filter((p) => !p.sold_out).map((product) => ({ product, folded: fold(product.name) }));

const matches = <T>(entries: OrderableCatalog<T>, query: string): T[] => {
  const q = fold(query.trim());
  return entries.filter((e) => !q || e.folded.includes(q)).map((e) => e.product);
};

/** Productos que se pueden pedir: no agotados en el local, filtrados por nombre sin importar mayúsculas ni tildes. */
export function filterOrderableProducts<T extends Orderable>(products: T[], query: string): T[] {
  return matches(orderableEntries(products), query);
}

/**
 * Índice del catálogo pedible, ordenado por categoría (GET /products no viene agrupado).
 * Con `availability` deja afuera lo que está fuera de horario ahora; sin él, solo mira el agotado del local.
 * Las categorías desconocidas van al final.
 */
export function buildOrderableCatalog<T extends Orderable & { category_id: string; slots?: AvailabilitySlot[] }>(
  products: T[],
  categories: { category_id: string; sort_order: number; slots?: AvailabilitySlot[] }[],
  availability?: { timeZone: string; now: Date },
): OrderableCatalog<T> {
  const order = new Map(categories.map((c) => [c.category_id, c.sort_order]));
  const rank = (p: T) => order.get(p.category_id) ?? Number.POSITIVE_INFINITY;
  const entries = orderableEntries(products);
  const check = availability ? createAvailabilityCheck({ categories, ...availability }) : null;
  const eligible = check ? entries.filter((entry) => check(entry.product)) : entries;
  return eligible
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const ra = rank(a.entry.product);
      const rb = rank(b.entry.product);
      if (ra === rb) return a.index - b.index;
      return ra < rb ? -1 : 1;
    })
    .map(({ entry }) => entry);
}

/** Productos del índice que coinciden con el texto y, si hay, con la categoría. */
export function searchOrderable<T extends { category_id: string }>(
  catalog: OrderableCatalog<T>,
  query: string,
  categoryId: string | null,
): T[] {
  const inCategory = categoryId ? catalog.filter((e) => e.product.category_id === categoryId) : catalog;
  return matches(inCategory, query);
}

/** Deja en la orden solo las líneas pedibles ahora (agotado del local + franjas + zona), conservando el orden. */
export function keepOrderable<L extends { productId: string }>(
  lines: L[],
  products: { product_id: string; sold_out?: boolean; category_id?: string; slots?: AvailabilitySlot[] }[],
  availability: AvailabilityContext,
): L[] {
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const check = createAvailabilityCheck(availability);
  return lines.filter((line) => {
    const product = byId.get(line.productId);
    return Boolean(product) && check(product!);
  });
}

/** Etiqueta del botón del pie en teléfono: abre el resumen de la orden. */
export function orderBarLabel(count: number, totalCents: number): string {
  return count === 0 ? 'Ver orden' : `Ver orden (${count}) · ${formatCents(totalCents)}`;
}

export function createOrderErrorMessage(error: unknown, childNames?: ReadonlyMap<string, string>): string {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_OPTIONS') {
      return comboErrorMessage(error, childNames) ?? invalidOptionsMessage(error) ?? 'Revisá las opciones elegidas en la orden.';
    }
    if (error.code === 'PRODUCTS_UNAVAILABLE') {
      // F6: un hijo agotado o fuera de franja bloquea el combo y nombra el componente.
      const combo = comboErrorMessage(error, childNames);
      if (combo) return combo;
      const names = error.unavailableNames.join(', ');
      if (error.unavailableReasons.includes('option_unavailable')) {
        return names
          ? `Una opción elegida ya no está disponible (${names}). Quitamos esa configuración de la orden.`
          : 'Una opción elegida ya no está disponible. Quitamos esa configuración de la orden.';
      }
      return names
        ? `Ya no están disponibles: ${names}. Los quitamos de la orden.`
        : 'Algunos productos ya no están disponibles. Los quitamos de la orden.';
    }
    if (error.code === 'INVALID_DELIVERY') return 'Revisá los datos de entrega.';
    if (error.code === 'DELIVERY_MODE_NOT_OFFERED') return 'El local ya no ofrece ese modo de entrega.';
    if (error.code === 'STORE_CLOSED') return 'El local está cerrado en este horario.';
    if (error.code === 'STORE_NOT_FOUND') return 'No encontramos el local. Volvé a iniciar sesión.';
    if (error.status === 403) return 'No tenés permiso para crear órdenes.';
    if (error.status === 0) return 'No se pudo conectar con el servidor.';
  }
  return 'No se pudo crear la orden.';
}

export function orderErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // Cancelar una orden cobrada también puede fallar por el pago: mismo texto que el cobro.
    if (error.code === 'INVALID_PAYMENT_TRANSITION') return paymentErrorMessage(error);
    if (error.code === 'INVALID_STATUS_TRANSITION') return 'La orden ya cambió de estado. Actualizamos la lista.';
    if (error.status === 403) return 'No tenés permiso para esta acción.';
    if (error.status === 0) return 'No se pudo conectar con el servidor.';
  }
  return 'No se pudo actualizar la orden.';
}
