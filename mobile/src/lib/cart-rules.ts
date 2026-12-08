import { clamp } from '@/components/ui/mostrador/clamp';
import type { PublicCatalog, PublicOptionGroup } from '@/lib/api';
import { catalogAvailability } from '@/lib/catalog-availability';
import { formatCents } from '@/lib/format-price';
import {
  canonicalOptionKey,
  lineUnitCents,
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
  /** Precio unitario congelado: base vigente + recargos de las opciones elegidas. */
  priceCents: number;
  imageUrl: string | null;
  quantity: number;
  /** Opciones elegidas (F5); [] = producto sin configuración. */
  options: OptionSelection[];
};

type CatalogProduct = {
  product_id: string;
  name: string;
  price: string;
  image_url: string | null;
};

/**
 * Identidad de una línea: producto + configuración. Dos líneas del mismo producto con
 * opciones distintas son líneas distintas; sin opciones la clave es el product_id.
 */
export function lineKey(line: Pick<CartLine, 'productId' | 'options'>): string {
  const options = canonicalOptionKey(line.options);
  return options ? `${line.productId}|${options}` : line.productId;
}

/** Etiqueta del CTA de carrito: vacío, singular o plural con total. */
export function cartButtonLabel(itemCount: number, totalCents: number): string {
  if (itemCount === 0) return 'Ver carrito';
  const plural = itemCount === 1 ? 'producto' : 'productos';
  return `Ver carrito · ${itemCount} ${plural} · ${formatCents(totalCents)}`;
}

/**
 * Suma una línea; solo fusiona configuraciones idénticas del mismo producto. El `price`
 * que se pasa ya es el unitario a congelar (base vigente + recargos si hay opciones).
 */
export function addLine(
  lines: CartLine[],
  product: CatalogProduct,
  quantity = 1,
  options: OptionSelection[] = [],
): { lines: CartLine[]; rejected: boolean } {
  const key = lineKey({ productId: product.product_id, options });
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

/** Monto unitario a congelar al agregar una configuración: base viva + recargos (F5). */
export const configuredUnitCents = (
  basePrice: string,
  groups: readonly OptionGroupRef[],
  options: readonly OptionSelection[],
): number => lineUnitCents(Math.round(Number(basePrice) * 100), groups, options);

/** Grupos por producto del catálogo cargado; [] = producto sin grupos. */
export function catalogOptionGroups(catalog: PublicCatalog): Map<string, PublicOptionGroup[]> {
  const byProduct = new Map<string, PublicOptionGroup[]>();
  for (const category of catalog.categories) {
    for (const product of category.products) byProduct.set(product.product_id, product.option_groups);
  }
  return byProduct;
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
 * carrito marca la línea (no se inventa un precio).
 * Si ningún `priceCents` cambia, devuelve la misma referencia para no
 * re-renderizar ni reescribir el carrito persistido.
 */
export function reevaluatePrices(lines: CartLine[], catalog: PublicCatalog, now: Date): CartLine[] {
  const prices = catalogAvailability(catalog, now).prices;
  const groups = catalogOptionGroups(catalog);
  let changed = false;
  const next = lines.map((line) => {
    const amount = prices[line.productId];
    if (amount === undefined) return line;
    const baseCents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(baseCents)) return line;
    const productGroups = groups.get(line.productId) ?? [];
    if (line.options.length > 0 && validateSelection(productGroups, line.options).length > 0) return line;
    const priceCents = lineUnitCents(baseCents, productGroups, line.options);
    if (priceCents === line.priceCents) return line;
    changed = true;
    return { ...line, priceCents };
  });
  return changed ? next : lines;
}

/** Líneas totales del body: cada línea del carrito más sus hijas de opción. */
export const orderLineCount = (lines: readonly Pick<CartLine, 'options'>[]): number =>
  lines.reduce((sum, line) => sum + 1 + line.options.length, 0);

/** Mensaje del tope de 500 líneas totales; null si el pedido entra. */
export const orderLinesLimitMessage = (lines: readonly Pick<CartLine, 'options'>[]): string | null =>
  orderLineCount(lines) > MAX_ORDER_LINES
    ? `El pedido admite hasta ${MAX_ORDER_LINES} líneas en total (productos y opciones). Quitá líneas o volvé al catálogo para cambiar las opciones.`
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

/** Cuerpo del alta de pedido; `options` viaja solo cuando la línea tiene configuración. */
export function toOrderItems(lines: CartLine[]) {
  return lines.map((l) => ({
    product_id: l.productId,
    quantity: l.quantity,
    ...(l.options.length > 0 ? { options: l.options } : {}),
  }));
}

/** Carrito persistido: un carrito viejo sin `options` se lee como `[]`. */
const toOptions = (raw: unknown): OptionSelection[] =>
  Array.isArray(raw)
    ? raw.flatMap((value): OptionSelection[] => {
        if (typeof value !== 'object' || value === null) return [];
        const { option_id, quantity } = value as Record<string, unknown>;
        if (typeof option_id !== 'string' || !option_id) return [];
        const qty = typeof quantity === 'number' && Number.isInteger(quantity) && quantity >= 1 ? quantity : 1;
        return [{ option_id, quantity: qty }];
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
      ? data.map((line) => ({ ...line, options: toOptions(line.options) }))
      : [];
  } catch {
    return [];
  }
}
