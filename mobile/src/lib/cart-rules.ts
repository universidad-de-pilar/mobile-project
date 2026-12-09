import { clamp } from '@/components/ui/mostrador/clamp';
import type { PublicCatalog, PublicCombo, PublicOptionGroup } from '@/lib/api';
import { catalogAvailability } from '@/lib/catalog-availability';
import {
  canonicalChildrenKey,
  comboChildrenLabel,
  comboUnitCents,
  validateComboSelection,
  type ChildGroupsLookup,
  type ComboChildSelection,
  type ComboStructureRef,
} from '@/lib/combo-rules';
import { formatCents } from '@/lib/format-price';
import {
  canonicalOptionKey,
  lineUnitCents,
  selectionLabel,
  validateSelection,
  type OptionGroupRef,
  type OptionSelection,
} from '@/lib/option-rules';

export const MAX_QUANTITY = 50;
export const MAX_LINES = 50;
/** Tope de líneas totales del pedido (padres + hijas de opción), espejo del servidor. */
export const MAX_ORDER_LINES = 500;

export type CartLine = {
  productId: string;
  name: string;
  /** Precio unitario congelado: base vigente + recargos de las opciones y de los hijos elegidos. */
  priceCents: number;
  imageUrl: string | null;
  quantity: number;
  /** Opciones elegidas (F5); [] = producto sin configuración. */
  options: OptionSelection[];
  /** Hijos de un combo (F6); [] = producto simple o combo de composición pura. */
  children: ComboChildSelection[];
};

type CatalogProduct = {
  product_id: string;
  name: string;
  price: string;
  image_url: string | null;
};

/**
 * Identidad de una línea: producto + configuración. Dos líneas del mismo producto con
 * opciones o hijos distintos son líneas distintas; sin configuración la clave es el product_id.
 */
export function lineKey(line: Pick<CartLine, 'productId' | 'options' | 'children'>): string {
  const options = canonicalOptionKey(line.options);
  const children = canonicalChildrenKey(line.children);
  const suffix = [options, children ? `c:${children}` : ''].filter(Boolean).join('|');
  return suffix ? `${line.productId}|${suffix}` : line.productId;
}

/** Etiqueta del CTA de carrito: vacío, singular o plural con total. */
export function cartButtonLabel(itemCount: number, totalCents: number): string {
  if (itemCount === 0) return 'Ver carrito';
  const plural = itemCount === 1 ? 'producto' : 'productos';
  return `Ver carrito · ${itemCount} ${plural} · ${formatCents(totalCents)}`;
}

/**
 * Suma una línea; solo fusiona configuraciones idénticas del mismo producto. El `price`
 * que se pasa ya es el unitario a congelar (base vigente + recargos si hay configuración).
 */
export function addLine(
  lines: CartLine[],
  product: CatalogProduct,
  quantity = 1,
  options: OptionSelection[] = [],
  children: ComboChildSelection[] = [],
): { lines: CartLine[]; rejected: boolean } {
  const key = lineKey({ productId: product.product_id, options, children });
  const existing = lines.find((l) => lineKey(l) === key);
  if (existing) {
    return { lines: setQuantity(lines, key, existing.quantity + quantity), rejected: false };
  }
  if (lines.length >= MAX_LINES) return { lines, rejected: true };
  const line: CartLine = {
    productId: product.product_id,
    name: product.name,
    priceCents: Math.round(Number(product.price) * 100),
    imageUrl: product.image_url,
    quantity: clamp(Math.round(quantity), 1, MAX_QUANTITY),
    options,
    children,
  };
  return { lines: [...lines, line], rejected: false };
}

/** Fija la cantidad de una línea por su clave; con una sola configuración equivale al product_id. */
export function setQuantity(lines: CartLine[], key: string, quantity: number): CartLine[] {
  if (!Number.isFinite(quantity)) return lines;
  const q = clamp(Math.round(quantity), 1, MAX_QUANTITY);
  return lines.map((l) => (lineKey(l) === key ? { ...l, quantity: q } : l));
}

// Stepper minus at quantity 1 asks for 0, which removes the line.
export function changeQuantity(lines: CartLine[], key: string, quantity: number): CartLine[] {
  return quantity < 1 ? removeLine(lines, key) : setQuantity(lines, key, quantity);
}

export function removeLine(lines: CartLine[], key: string): CartLine[] {
  return lines.filter((l) => lineKey(l) !== key);
}

export function totalCents(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.priceCents * l.quantity, 0);
}

/**
 * Monto unitario a congelar al agregar una configuración: base viva + recargos (F5).
 */
export const configuredUnitCents = (
  basePrice: string,
  groups: readonly OptionGroupRef[],
  options: readonly OptionSelection[],
): number => lineUnitCents(Math.round(Number(basePrice) * 100), groups, options);

/**
 * Unitario a congelar de un combo (F6): base vigente + recargos de las opciones del combo y de
 * los hijos elegidos (recargo del item y deltas de sus opciones, por unidad del hijo).
 */
export function configuredComboUnitCents(
  basePrice: string,
  groups: readonly OptionGroupRef[],
  options: readonly OptionSelection[],
  combo: ComboStructureRef | null,
  children: readonly ComboChildSelection[],
  groupsOf: ChildGroupsLookup,
): number {
  const withOptions = lineUnitCents(Math.round(Number(basePrice) * 100), groups, options);
  return combo ? comboUnitCents(withOptions, combo, children, groupsOf) : withOptions;
}

/** Grupos por producto del catálogo cargado; [] = producto sin grupos. */
export function catalogOptionGroups(catalog: PublicCatalog): Map<string, PublicOptionGroup[]> {
  const byProduct = new Map<string, PublicOptionGroup[]>();
  for (const category of catalog.categories) {
    for (const product of category.products) {
      byProduct.set(product.product_id, product.option_groups);
      // Los hijos de un combo traen sus grupos inline (F6-N8) y pueden no venderse sueltos.
      for (const slot of product.combo?.slots ?? []) {
        for (const item of slot.items) {
          if (!byProduct.has(item.product_id)) byProduct.set(item.product_id, item.option_groups);
        }
      }
    }
  }
  return byProduct;
}

/** Consulta de grupos por producto (fijos y de hijos) para las reglas de combo. */
export const childGroupsLookup =
  (groups: ReadonlyMap<string, readonly OptionGroupRef[]>): ChildGroupsLookup =>
  (productId) =>
    groups.get(productId) ?? [];

/** Estructura de los combos del catálogo, con las franjas y grupos inline de cada hijo. */
export const catalogCombos = (catalog: PublicCatalog): Map<string, PublicCombo> =>
  comboStructuresByProduct(catalog.categories.flatMap((category) => category.products));

/** Nombre de cada hijo de combo del catálogo, para nombrarlo en un 400 del servidor (F6). */
export function comboChildNames(catalog: PublicCatalog | null): Map<string, string> {
  const names = new Map<string, string>();
  if (!catalog) return names;
  for (const category of catalog.categories) {
    for (const product of category.products) {
      for (const slot of product.combo?.slots ?? []) {
        for (const item of slot.items) names.set(item.product_id, item.name);
      }
    }
  }
  return names;
}

/**
 * Configuración visible de una línea: sus opciones propias y, si es un combo, sus componentes
 * («Papas grandes · Gaseosa · Cheddar»). Vacío cuando no hay nada que mostrar.
 */
export function lineConfigurationLabel(
  line: Pick<CartLine, 'productId' | 'options' | 'children'>,
  groups: ReadonlyMap<string, readonly OptionGroupRef[]>,
  combos: ReadonlyMap<string, ComboStructureRef>,
): string {
  const own = selectionLabel(groups.get(line.productId) ?? [], line.options);
  const combo = combos.get(line.productId);
  const children = combo ? comboChildrenLabel(combo, line.children, childGroupsLookup(groups)) : '';
  return [own, children].filter(Boolean).join(' · ');
}

/** Nombre de cada opción del catálogo, para identificar la que dejó de estar disponible. */
export function optionNamesById(catalog: PublicCatalog | null): Map<string, string> {
  const names = new Map<string, string>();
  if (!catalog) return names;
  for (const groups of catalogOptionGroups(catalog).values()) {
    for (const group of groups) for (const option of group.options) names.set(option.option_id, option.name);
  }
  return names;
}

/**
 * Reevalúa el precio de cada línea contra el catálogo y el reloj del local.
 * Un producto que ya no está en el catálogo conserva el precio congelado (el
 * servidor lo rechazará con 409). En una línea con opciones se recalcula base
 * vigente + deltas solo si la configuración sigue siendo válida; si una opción
 * desapareció o el grupo se desasignó, se conserva el precio congelado y el
 * carrito marca la línea (no se inventa un precio). En un combo se suman además
 * los recargos de los hijos elegidos, y una estructura cambiada conserva el precio.
 * Si ningún `priceCents` cambia, devuelve la misma referencia para no
 * re-renderizar ni reescribir el carrito persistido.
 */
export function reevaluatePrices(lines: CartLine[], catalog: PublicCatalog, now: Date): CartLine[] {
  const prices = catalogAvailability(catalog, now).prices;
  const groups = catalogOptionGroups(catalog);
  const groupsOf = childGroupsLookup(groups);
  const combos = catalogCombos(catalog);
  let changed = false;
  const next = lines.map((line) => {
    const amount = prices[line.productId];
    if (amount === undefined) return line;
    const baseCents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(baseCents)) return line;
    const productGroups = groups.get(line.productId) ?? [];
    if (line.options.length > 0 && validateSelection(productGroups, line.options).length > 0) return line;
    const combo = combos.get(line.productId);
    // Estructura cambiada (hijo o slot eliminado) o combo que ya no existe: precio congelado.
    if (line.children.length > 0 && !combo) return line;
    if (combo && validateComboSelection(combo, line.children, groupsOf).length > 0) return line;
    const withOptions = lineUnitCents(baseCents, productGroups, line.options);
    const priceCents = combo ? comboUnitCents(withOptions, combo, line.children, groupsOf) : withOptions;
    if (priceCents === line.priceCents) return line;
    changed = true;
    return { ...line, priceCents };
  });
  return changed ? next : lines;
}

/** Estructura por producto de un listado (patrón `catalogOptionGroups`); sin combo = ausente. */
export function comboStructuresByProduct<
  T extends ComboStructureRef,
  P extends { product_id: string; combo?: T | null },
>(products: readonly P[]): Map<string, T> {
  const byProduct = new Map<string, T>();
  for (const product of products) if (product.combo) byProduct.set(product.product_id, product.combo);
  return byProduct;
}

/**
 * Grupos F5 de los hijos resueltos desde la propia estructura del combo (F6-N8): sirve cuando el
 * hijo no está en el catálogo como producto suelto (hoja del autopedido y congelado del carrito).
 */
export const comboChildGroups = <T extends { product_id: string; option_groups?: readonly OptionGroupRef[] }>(
  combo: { slots: readonly { items: readonly T[] }[] } | null | undefined,
): ChildGroupsLookup =>
  (productId) => {
    for (const slot of combo?.slots ?? []) {
      for (const item of slot.items) if (item.product_id === productId) return item.option_groups ?? [];
    }
    return [];
  };

/** Hijos fijos que el servidor expande aunque el body no traiga su entrada `{ slot_id }`. */
const fixedChildrenMissing = (
  line: Pick<CartLine, 'children'>,
  combo: ComboStructureRef | undefined,
): number =>
  combo
    ? combo.slots.filter(
        (slot) =>
          slot.kind === 'fixed' &&
          slot.items.length > 0 &&
          !line.children.some((child) => child.slot_id === slot.slot_id),
      ).length
    : 0;

/**
 * Líneas totales del body: cada línea más sus opciones, los hijos del combo con sus opciones
 * y los hijos fijos que el servidor expande sin entrada en `children` (F6-D-6).
 */
export const orderLineCount = (
  lines: readonly Pick<CartLine, 'productId' | 'options' | 'children'>[],
  combos?: ReadonlyMap<string, ComboStructureRef>,
): number =>
  lines.reduce(
    (sum, line) =>
      sum +
      1 +
      line.options.length +
      line.children.reduce((children, child) => children + 1 + (child.options?.length ?? 0), 0) +
      fixedChildrenMissing(line, combos?.get(line.productId)),
    0,
  );

/** Mensaje del tope de 500 líneas totales; null si el pedido entra. */
export const orderLinesLimitMessage = (
  lines: readonly Pick<CartLine, 'productId' | 'options' | 'children'>[],
  combos?: ReadonlyMap<string, ComboStructureRef>,
): string | null =>
  orderLineCount(lines, combos) > MAX_ORDER_LINES
    ? `El pedido admite hasta ${MAX_ORDER_LINES} líneas en total (productos, componentes y opciones). Quitá líneas o volvé al catálogo para cambiar las opciones.`
    : null;

export const lineTotalCents = (line: CartLine): number => line.priceCents * line.quantity;

/** Cantidad total por producto, sumando todas sus configuraciones (stepper de la tarjeta). */
export function quantityByProduct(lines: CartLine[]): Map<string, number> {
  const quantities = new Map<string, number>();
  for (const line of lines) {
    quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
  }
  return quantities;
}

/** Cuerpo del alta de pedido; `options` y `children` viajan solo cuando la línea los tiene. */
export function toOrderItems(lines: CartLine[]) {
  return lines.map((l) => ({
    product_id: l.productId,
    quantity: l.quantity,
    ...(l.options.length > 0 ? { options: l.options } : {}),
    ...(l.children.length > 0 ? { children: l.children } : {}),
  }));
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Carrito persistido: un carrito viejo sin `options` o sin `children` se lee como []. */
const toOptions = (raw: unknown): OptionSelection[] =>
  Array.isArray(raw)
    ? raw.flatMap((value): OptionSelection[] => {
        if (!isRecord(value)) return [];
        const { option_id, quantity } = value;
        if (typeof option_id !== 'string' || !option_id) return [];
        const qty = typeof quantity === 'number' && Number.isInteger(quantity) && quantity >= 1 ? quantity : 1;
        return [{ option_id, quantity: qty }];
      })
    : [];

const toChildren = (raw: unknown): ComboChildSelection[] =>
  Array.isArray(raw)
    ? raw.flatMap((value): ComboChildSelection[] => {
        if (!isRecord(value)) return [];
        const slot_item_id = typeof value.slot_item_id === 'string' && value.slot_item_id ? value.slot_item_id : undefined;
        const slot_id = typeof value.slot_id === 'string' && value.slot_id ? value.slot_id : undefined;
        // Exactamente uno de los dos ids identifica al hijo.
        if (Boolean(slot_item_id) === Boolean(slot_id)) return [];
        const options = toOptions(value.options);
        return [{
          ...(slot_item_id ? { slot_item_id } : {}),
          ...(slot_id ? { slot_id } : {}),
          ...(options.length > 0 ? { options } : {}),
        }];
      })
    : [];

const isLine = (l: unknown): l is CartLine =>
  typeof l === 'object' && l !== null &&
  typeof (l as CartLine).productId === 'string' &&
  typeof (l as CartLine).name === 'string' &&
  Number.isInteger((l as CartLine).priceCents) &&
  Number.isInteger((l as CartLine).quantity) &&
  (l as CartLine).quantity >= 1 && (l as CartLine).quantity <= MAX_QUANTITY;

export function parseCart(raw: string | null): CartLine[] {
  try {
    const data: unknown = JSON.parse(raw ?? '');
    return Array.isArray(data) && data.length <= MAX_LINES && data.every(isLine)
      ? data.map((line) => ({
          ...line,
          options: toOptions(line.options),
          children: toChildren((line as { children?: unknown }).children),
        }))
      : [];
  } catch {
    return [];
  }
}
