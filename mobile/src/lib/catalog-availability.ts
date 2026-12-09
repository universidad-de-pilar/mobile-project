import type { CatalogCategory, PublicCatalog, PublicCombo, PublicProduct, PublicSlotItem } from '@/lib/api';
import {
  effectiveAvailabilityText,
  effectiveSlots,
  isAvailableAtLocalParts,
  toLocalDate,
  toLocalParts,
  type AvailabilitySlot,
  type LocalParts,
} from '@/lib/availability-rules';
import { effectivePriceAmount } from '@/lib/price-rules';
import { slotLabel } from '@/lib/schedule-rules';

/**
 * Estado efectivo de un producto/categoría del catálogo público (F2-D-4).
 * Espejo de la regla del backend (`isAvailableNow`): el servidor ya ocultó
 * los agotados del local, así que acá `is_available` es implícitamente `true`.
 */
export type AvailabilityState = {
  /** `true` cuando está fuera de las franjas de su producto o de su categoría. */
  disabled: boolean;
  /** Texto corto "Disponible de ..." para la tarjeta/lista; null si está disponible. */
  label: string | null;
};

export type CatalogAvailability = {
  categories: Record<string, AvailabilityState>;
  products: Record<string, AvailabilityState>;
  /** Precio vigente por producto (`effectivePriceAmount`), base o condicionado. */
  prices: Record<string, string>;
  /** Hay franjas en alguna categoría o producto: la tarjeta reserva la línea fija. */
  hasSlots: boolean;
};

type ProductWithCategory = { product: PublicProduct; category: CatalogCategory };

/** Índice producto -> categoría para resolver la intersección y el horario a mostrar. */
export function productIndex(catalog: PublicCatalog): Map<string, ProductWithCategory> {
  const index = new Map<string, ProductWithCategory>();
  for (const category of catalog.categories) {
    for (const product of category.products) index.set(product.product_id, { product, category });
  }
  return index;
}

/**
 * Estado del producto: la regla de disponibilidad sale siempre de
 * `isAvailableAtLocalParts` (misma regla que el backend). El texto explica la
 * ventana efectiva (intersección de franjas de producto y categoría).
 */
function productState(
  categorySlots: AvailabilitySlot[],
  productSlots: AvailabilitySlot[],
  parts: LocalParts,
): AvailabilityState {
  const available = isAvailableAtLocalParts(
    { is_available: true, categorySlots, productSlots },
    parts,
  );
  if (available) return { disabled: false, label: null };
  return { disabled: true, label: effectiveAvailabilityText(categorySlots, productSlots) };
}

function categoryState(slots: AvailabilitySlot[], parts: LocalParts): AvailabilityState {
  const available = isAvailableAtLocalParts(
    { is_available: true, categorySlots: slots, productSlots: [] },
    parts,
  );
  return { disabled: !available, label: available ? null : effectiveAvailabilityText(slots, []) };
}

/** `true` si alguna categoría o producto del catálogo tiene franjas. */
export function catalogHasSlots(catalog: PublicCatalog): boolean {
  return catalog.categories.some(
    (category) => category.slots.length > 0 || category.products.some((product) => product.slots.length > 0),
  );
}

/** `true` si algún hijo de combo tiene franjas propias o de su categoría (F6-D-5). */
export function catalogHasComboSlots(catalog: PublicCatalog): boolean {
  return catalog.categories.some((category) =>
    category.products.some((product) =>
      (product.combo?.slots ?? []).some((slot) =>
        slot.items.some((item) => item.slots.length > 0 || item.category_slots.length > 0),
      ),
    ),
  );
}

/** `true` si algún producto tiene precios condicionados (el base no cuenta). */
export function catalogHasPrices(catalog: PublicCatalog): boolean {
  return catalog.categories.some((category) => category.products.some((product) => product.prices.length > 0));
}

/** Hay algo dependiente del reloj: franjas de disponibilidad o precios condicionados. */
export function catalogHasDynamicAvailability(catalog: PublicCatalog): boolean {
  // Las franjas de un hijo de combo cambian su disponibilidad aunque el combo no tenga franjas.
  return catalogHasSlots(catalog) || catalogHasPrices(catalog) || catalogHasComboSlots(catalog);
}

/** Estado de todo el catálogo para un instante y la zona del local (payload sin tiempo). */
export function catalogAvailability(catalog: PublicCatalog, now: Date): CatalogAvailability {
  // Una sola conversión local por instante: fecha para precios y partes para horarios.
  const date = toLocalDate(now, catalog.store.timezone);
  const parts = toLocalParts(now, catalog.store.timezone);
  const categories: Record<string, AvailabilityState> = {};
  const products: Record<string, AvailabilityState> = {};
  const prices: Record<string, string> = {};
  let hasSlots = false;

  for (const category of catalog.categories) {
    categories[category.category_id] = categoryState(category.slots, parts);
    if (category.slots.length > 0) hasSlots = true;
    for (const product of category.products) {
      products[product.product_id] = productState(category.slots, product.slots, parts);
      prices[product.product_id] = effectivePriceAmount(product.price, product.prices, date, parts.dayBit, parts.time);
      if (product.slots.length > 0) hasSlots = true;
    }
  }

  return { categories, products, prices, hasSlots };
}

/** Franjas efectivas de la ficha de detalle (producto ∩ categoría), ya formateadas. */
export function scheduleLabels(categorySlots: AvailabilitySlot[], productSlots: AvailabilitySlot[]): string[] {
  return effectiveSlots(categorySlots, productSlots).map((slot) => slotLabel(slot.days, slot.start, slot.end));
}

/** Estado de los hijos de un combo para el instante local (D-5). */
export type ComboChildAvailability = {
  /** `slot_item_id` de los hijos de elección fuera de su horario: hoy no se pueden elegir. */
  outOfSchedule: Set<string>;
  /** Hijos fijos que bloquean el combo, con el motivo ya formateado. */
  fixedBlocked: { slot_id: string; name: string; label: string | null }[];
  /** Slots de elección que, con los items disponibles ahora, no alcanzan su mínimo. */
  shortSlots: { slot_id: string; name: string; min_select: number }[];
};

/** Un hijo del combo se evalúa como un producto suelto: franjas de su categoría ∩ las suyas. */
const childAvailable = (item: PublicSlotItem, parts: LocalParts): boolean =>
  isAvailableAtLocalParts(
    { is_available: true, categorySlots: item.category_slots, productSlots: item.slots },
    parts,
  );

/**
 * Disponibilidad de los hijos del combo con el reloj del cliente (F6-D-5): un hijo fijo fuera de
 * horario bloquea el combo, un item de elección fuera de horario no se puede elegir y un slot que
 * se queda sin items suficientes tampoco. El catálogo ya excluye agotados y slots bajo mínimo.
 */
export function comboChildAvailability(combo: PublicCombo, parts: LocalParts): ComboChildAvailability {
  const outOfSchedule = new Set<string>();
  const fixedBlocked: ComboChildAvailability['fixedBlocked'] = [];
  const shortSlots: ComboChildAvailability['shortSlots'] = [];
  for (const slot of combo.slots) {
    if (slot.kind === 'fixed') {
      const item = slot.items[0];
      if (item && !childAvailable(item, parts)) {
        fixedBlocked.push({
          slot_id: slot.slot_id,
          name: item.name,
          label: effectiveAvailabilityText(item.category_slots, item.slots),
        });
      }
      continue;
    }
    let available = 0;
    for (const item of slot.items) {
      if (childAvailable(item, parts)) available += 1;
      else outOfSchedule.add(item.slot_item_id);
    }
    if (available < slot.min_select) {
      shortSlots.push({ slot_id: slot.slot_id, name: slot.name, min_select: slot.min_select });
    }
  }
  return { outOfSchedule, fixedBlocked, shortSlots };
}

/**
 * Estado de la tarjeta de un combo bloqueado por sus hijos (D-5), con el mismo criterio que la
 * hoja: un hijo fijo fuera de horario o un slot que no alcanza su mínimo lo dejan no disponible.
 */
export function comboBlockedState(
  availability: ComboChildAvailability | undefined,
): { disabled: boolean; label: string | null } {
  if (!availability) return { disabled: false, label: null };
  const fixed = availability.fixedBlocked[0];
  if (fixed) return { disabled: true, label: fixed.label ?? 'No disponible ahora' };
  if (availability.shortSlots.length > 0) return { disabled: true, label: 'No disponible ahora' };
  return { disabled: false, label: null };
}

