import type { PublicCatalog } from '@/lib/api';
import { catalogAvailability, type AvailabilityState } from '@/lib/catalog-availability';
import type { CartLine } from '@/lib/cart-rules';

export type CartAvailability = {
  /** Estado por producto del carrito que sigue en el catálogo. */
  statuses: Record<string, AvailabilityState>;
  /** Productos que ahora están fuera de horario; se bloquea el envío hasta quitarlos. */
  blocked: Set<string>;
};

/**
 * Cruza las líneas del carrito con el catálogo ya cargado. Un producto que ya no
 * figura en el catálogo (agotado manual) no se marca: no se conoce el motivo y el
 * 409 del servidor sigue siendo la red.
 */
export function cartAvailability(
  catalog: PublicCatalog | null,
  lines: readonly CartLine[],
  now: Date,
): CartAvailability {
  if (!catalog) return { statuses: {}, blocked: new Set() };
  const all = catalogAvailability(catalog, now);
  const statuses: Record<string, AvailabilityState> = {};
  const blocked = new Set<string>();
  for (const line of lines) {
    const state = all.products[line.productId];
    if (!state) continue;
    statuses[line.productId] = state;
    if (state.disabled) blocked.add(line.productId);
  }
  return { statuses, blocked };
}

/**
 * Mensaje del 409 `PRODUCTS_UNAVAILABLE`: nombra "fuera de horario" cuando ese es
 * el motivo y conserva el texto histórico para la no-disponibilidad manual.
 */
export function unavailableOrderMessage(names: readonly string[], reasons: readonly string[]): string {
  const list = names.length > 0 ? `: ${names.join(', ')}` : '';
  const outOfSchedule = reasons.includes('out_of_schedule');
  const other = reasons.some((reason) => reason !== 'out_of_schedule');
  if (outOfSchedule && !other) {
    return `Algunos productos están fuera de horario${list}. Quitálos de tu pedido para continuar.`;
  }
  if (outOfSchedule) {
    return `Algunos productos ya no están disponibles${list}; los que están fuera de horario no se pueden pedir ahora. Revisá tu pedido.`;
  }
  return `Algunos productos ya no están disponibles${list}. Revisá tu pedido.`;
}
