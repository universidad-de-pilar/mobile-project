import type { PublicCatalog, PublicCombo } from '@/lib/api';
import { toLocalParts, type LocalParts } from '@/lib/availability-rules';
import { catalogAvailability, comboChildAvailability, type AvailabilityState } from '@/lib/catalog-availability';
import {
  catalogCombos,
  catalogOptionGroups,
  childGroupsLookup,
  lineKey,
  orderLinesLimitMessage,
  type CartLine,
} from '@/lib/cart-rules';
import { comboSelectionErrorMessage } from '@/lib/combo-rules';
import { selectionErrorMessage, unpickableRequiredGroups, type OptionGroupRef } from '@/lib/option-rules';

/** Carrito viejo sin opciones para un producto que hoy pide un grupo obligatorio. */
const MISSING_REQUIRED_OPTIONS =
  'Este producto ahora pide opciones obligatorias: quitá la línea y volvé a agregarlo.';

/** La línea trae componentes de un combo que el catálogo ya no expone (estructura F6 cambiada). */
const COMBO_CONFIGURATION_CHANGED =
  'La configuración del combo cambió: quitá la línea y volvé a agregarla.';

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

/**
 * Motivo por el que un combo del carrito ya no se puede pedir (D-5): la selección dejó de ser
 * válida, un hijo fijo está fuera de su horario, un slot se quedó sin items suficientes o un
 * componente elegido hoy no está disponible. Null si sigue siendo pedible.
 */
function comboLineMessage(
  line: Pick<CartLine, 'children'>,
  combo: PublicCombo,
  groupsOf: (productId: string) => readonly OptionGroupRef[],
  parts: LocalParts,
): string | null {
  const selection = comboSelectionErrorMessage(combo, line.children, groupsOf);
  if (selection) return selection;
  const childState = comboChildAvailability(combo, parts);
  const fixed = childState.fixedBlocked[0];
  if (fixed) {
    return `El combo no se puede pedir ahora: «${fixed.name}» no está disponible${fixed.label ? ` (${fixed.label})` : ''}.`;
  }
  const short = childState.shortSlots[0];
  if (short) {
    return `El combo no se puede pedir ahora: «${short.name}» no tiene suficientes opciones disponibles.`;
  }
  const items = combo.slots.flatMap((slot) => slot.items);
  const chosen = line.children.find(
    (child) => child.slot_item_id !== undefined && childState.outOfSchedule.has(child.slot_item_id),
  );
  if (chosen?.slot_item_id) {
    const item = items.find((candidate) => candidate.slot_item_id === chosen.slot_item_id);
    return item
      ? `«${item.name}» no está disponible ahora: elegí otro componente del combo.`
      : 'Un componente elegido del combo no está disponible ahora: volvé a configurarlo.';
  }
  return null;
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
 * se marcan: no se pueden pedir y el servidor las rechazaría. En un combo se suman
 * las reglas de sus hijos (D-5) con el reloj del local. El tope de líneas
 * totales del body se evalúa aunque falte el catálogo.
 */
export function cartAvailability(
  catalog: PublicCatalog | null,
  lines: readonly CartLine[],
  now: Date,
): CartAvailability {
  if (!catalog) return { statuses: {}, invalid: {}, blocked: new Set(), linesLimit: orderLinesLimitMessage(lines) };
  // Estructura de los combos del catálogo: los hijos fijos expandidos cuentan para el tope.
  const combos = catalogCombos(catalog);
  const linesLimit = orderLinesLimitMessage(lines, combos);
  const all = catalogAvailability(catalog, now);
  const groups = catalogOptionGroups(catalog);
  const groupsOf = childGroupsLookup(groups);
  const parts = toLocalParts(now, catalog.store.timezone);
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
      const combo = combos.get(line.productId);
      const own =
        line.options.length > 0
          ? selectionErrorMessage(productGroups, line.options)
          : noOptionsMessage(productGroups);
      // La línea trae hijos pero el producto ya no expone su estructura (se dejó de ser combo).
      const structure = line.children.length > 0 && !combo ? COMBO_CONFIGURATION_CHANGED : null;
      const message = structure ?? own ?? (combo ? comboLineMessage(line, combo, groupsOf, parts) : null);
      if (message) {
        invalid[key] = message;
        blocked.add(key);
      }
    }
  }
  return { statuses, invalid, blocked, linesLimit };
}

/** Hijo bloqueante de un combo en un 409: el combo y el hijo que el servidor informa. */
export type UnavailableComboChild = { combo: string | null; child: string | null };

/**
 * Mensaje del 409 `PRODUCTS_UNAVAILABLE`: nombra "fuera de horario" cuando ese es
 * el motivo y conserva el texto histórico para la no-disponibilidad manual. Con
 * `option_unavailable` identifica la opción desactivada por su nombre cuando el
 * catálogo la conoce; con `child_unavailable` nombra el hijo bloqueante del combo (F6).
 */
export function unavailableOrderMessage(
  names: readonly string[],
  reasons: readonly string[],
  optionNames: readonly string[] = [],
  comboChildren: readonly UnavailableComboChild[] = [],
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
  if (reasons.includes('child_unavailable')) {
    const [first] = comboChildren;
    if (first?.combo && first.child) {
      return `El combo «${first.combo}» tiene un componente que ya no está disponible: ${first.child}. Revisá tu pedido.`;
    }
    if (first?.combo) return `El combo «${first.combo}» tiene un componente que ya no está disponible. Revisá tu pedido.`;
    if (comboChildren.length === 0) return 'Un componente de un combo ya no está disponible. Revisá tu pedido.';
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
