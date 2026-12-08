import type { PublicCatalog } from '@/lib/api';
import { catalogAvailability, type AvailabilityState } from '@/lib/catalog-availability';
import { catalogOptionGroups, lineKey, orderLinesLimitMessage, type CartLine } from '@/lib/cart-rules';
import { selectionErrorMessage, unpickableRequiredGroups, type OptionGroupRef } from '@/lib/option-rules';

/** Carrito viejo sin opciones para un producto que hoy pide un grupo obligatorio. */
const MISSING_REQUIRED_OPTIONS =
  'Este producto ahora pide opciones obligatorias: quitá la línea y volvé a agregarlo.';

/**
 * Mensaje de una línea sin opciones: si un grupo obligatorio no tiene opciones disponibles, el
 * producto no se puede pedir hoy (mismo criterio que la hoja); si no, la línea es de un carrito viejo.
 */
function noOptionsMessage(groups: readonly OptionGroupRef[]): string | null {
  const blocked = unpickableRequiredGroups(groups);
  if (blocked.length > 0) {
    const names = blocked.map((group) => `«${group.name}»`).join(', ');
    return `Este producto no se puede pedir ahora: ${names} ${blocked.length === 1 ? 'no tiene' : 'no tienen'} opciones disponibles.`;
  }
  return groups.some((group) => group.min_select >= 1) ? MISSING_REQUIRED_OPTIONS : null;
}

export type CartAvailability = {
  /** Estado por línea (`lineKey`): dos configuraciones del mismo producto no se pisan. */
  statuses: Record<string, AvailabilityState>;
  /** Mensaje por línea cuya configuración ya no se puede pedir (opción o grupo eliminado). */
  invalid: Record<string, string>;
  /** Líneas bloqueadas por horario o por configuración inválida. */
  blocked: Set<string>;
  /** Tope de líneas totales del pedido; null si entra. */
  linesLimit: string | null;
};

/**
 * Cruza las líneas del carrito con el catálogo ya cargado. Un producto que ya no
 * figura en el catálogo no se marca (no se conoce el motivo y el 409 del servidor
 * sigue siendo la red); sus opciones tampoco se pueden validar. Una configuración
 * que ya no existe o una línea vieja sin las opciones que hoy exige el producto sí
 * se marcan: no se pueden pedir y el servidor las rechazaría. El tope de líneas
 * totales del body se evalúa aunque falte el catálogo.
 */
export function cartAvailability(
  catalog: PublicCatalog | null,
  lines: readonly CartLine[],
  now: Date,
): CartAvailability {
  const linesLimit = orderLinesLimitMessage(lines);
  if (!catalog) return { statuses: {}, invalid: {}, blocked: new Set(), linesLimit };
  const all = catalogAvailability(catalog, now);
  const groups = catalogOptionGroups(catalog);
  const statuses: Record<string, AvailabilityState> = {};
  const invalid: Record<string, string> = {};
  const blocked = new Set<string>();
  for (const line of lines) {
    const key = lineKey(line);
    const state = all.products[line.productId];
    if (state) {
      statuses[key] = state;
      if (state.disabled) blocked.add(key);
    }
    const productGroups = groups.get(line.productId);
    if (productGroups) {
      const message = line.options.length > 0
        ? selectionErrorMessage(productGroups, line.options)
        : noOptionsMessage(productGroups);
      if (message) {
        invalid[key] = message;
        blocked.add(key);
      }
    }
  }
  return { statuses, invalid, blocked, linesLimit };
}

/**
 * Mensaje del 409 `PRODUCTS_UNAVAILABLE`: nombra "fuera de horario" cuando ese es
 * el motivo y conserva el texto histórico para la no-disponibilidad manual. Con
 * `option_unavailable` identifica la opción desactivada por su nombre cuando el
 * catálogo la conoce.
 */
export function unavailableOrderMessage(
  names: readonly string[],
  reasons: readonly string[],
  optionNames: readonly string[] = [],
): string {
  const list = names.length > 0 ? `: ${names.join(', ')}` : '';
  if (reasons.includes('option_unavailable')) {
    if (optionNames.length > 0) {
      const where = names.length > 0 ? ` de ${names.join(', ')}` : '';
      return `La opción «${optionNames[0]}»${where} ya no está disponible. Quitá o cambiá esa configuración para continuar.`;
    }
    const where = names.length > 0 ? ` en ${names.join(', ')}` : '';
    return `Una opción elegida${where} ya no está disponible. Quitá o cambiá esa configuración para continuar.`;
  }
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
