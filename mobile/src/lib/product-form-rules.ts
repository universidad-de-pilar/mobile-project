import { PARTIAL_DATE } from '@/lib/price-rules';
import type { Product, Tag } from '@/lib/admin-api';
import type { AvailabilitySlot } from '@/lib/availability-rules';
import { comboDraftFrom, toComboStructureInput, type ComboSlotDraft, type ProductType } from '@/lib/combo-rules';
import { isValidCalendarDate, validatePrices, type PriceIssue } from '@/lib/price-rules';
import { parsePrice, priceToInput } from '@/lib/product-rules';

/**
 * Formulario del editor de producto como datos puros: estado inicial, cuerpo de escritura,
 * cambios sin guardar y errores de los precios condicionados.
 */

/** Precio condicionado en el estado del formulario: el monto se edita como texto (coma decimal). */
export type PriceForm = {
  /** Id local solo para la lista (key estable); nunca se envía al backend. */
  id: string;
  amount: string;
  from: string | null;
  to: string | null;
  slots: AvailabilitySlot[];
};

let priceRowId = 0;
export const newPriceRowId = () => `price-${priceRowId++}`;

export type ProductFormState = {
  name: string;
  description: string;
  /** Precio base como texto (coma decimal). */
  price: string;
  categoryId: string;
  sku: string;
  selectedTags: string[];
  slots: AvailabilitySlot[];
  prices: PriceForm[];
  /** Grupos asignados en el orden del producto; el arreglo es el sort_order (F5). */
  groupIds: string[];
  productType: ProductType;
  /** Estructura del combo (F6); el orden es el sort_order. El editor les suma claves locales. */
  comboSlots: ComboSlotDraft[];
};

/** Estado inicial del formulario: vacío para un alta, el producto guardado para una edición. */
export function productFormFrom(product?: Product): ProductFormState {
  return {
    name: product?.name ?? '',
    description: product?.description ?? '',
    price: product ? priceToInput(product.price) : '',
    categoryId: product?.category_id ?? '',
    sku: product?.sku ?? '',
    selectedTags: product?.tags ?? [],
    slots: product?.slots ?? [],
    prices: (product?.prices ?? []).map((p) => ({
      id: newPriceRowId(),
      amount: priceToInput(p.amount),
      from: p.from,
      to: p.to,
      slots: p.slots,
    })),
    groupIds: (product?.option_groups ?? []).map((group) => group.group_id),
    productType: product?.product_type ?? 'simple',
    comboSlots: comboDraftFrom(product?.combo ?? null).slots,
  };
}

/**
 * Campos del alta y de la edición (sin la descripción, que cambia entre POST y PATCH).
 * Se arma solo con el formulario ya validado: los montos inválidos quedan en null.
 */
export function toProductFields(form: ProductFormState, tags: readonly Tag[]) {
  return {
    category_id: form.categoryId,
    name: form.name.trim(),
    price: parsePrice(form.price)!,
    sku: form.sku.trim(),
    // Orden canónico por sort_order, como lo devuelve el servidor.
    tags: tags.filter((tag) => form.selectedTags.includes(tag.code)).map((tag) => tag.code),
    slots: form.slots,
    // Reemplazo de conjunto: [] quita todos los condicionados.
    prices: form.prices.map((p) => ({ amount: parsePrice(p.amount)!, from: p.from, to: p.to, slots: p.slots })),
    // Reemplazo de conjunto: el orden del arreglo es el sort_order del producto.
    option_groups: form.groupIds,
    // F6: pasar a simple viaja con [] y el servidor borra la estructura en la misma transacción.
    product_type: form.productType,
    combo: form.productType === 'combo' ? toComboStructureInput(form.comboSlots) : { slots: [] },
  };
}

/** Descripción del cuerpo: vacía la borra en la edición (null) y no viaja en el alta. */
export function productDescription(form: ProductFormState, mode: 'create'): string | undefined;
export function productDescription(form: ProductFormState, mode: 'update'): string | null;
export function productDescription(form: ProductFormState, mode: 'create' | 'update'): string | null | undefined {
  const trimmed = form.description.trim();
  return mode === 'update' ? trimmed || null : trimmed || undefined;
}

/**
 * Hay cambios sin guardar en una edición: compara lo que se enviaría al guardar contra el
 * producto guardado. Una imagen elegida siempre cuenta; un monto inválido también (queda null).
 */
export function productDraftDirty(
  form: ProductFormState,
  product: Product,
  tags: readonly Tag[],
  imagePicked: boolean,
): boolean {
  if (imagePicked) return true;
  const body = (value: ProductFormState) =>
    JSON.stringify({ ...toProductFields(value, tags), description: productDescription(value, 'update') });
  return body(form) !== body(productFormFrom(product));
}

const hasPartialDate = (p: PriceForm) => p.from === PARTIAL_DATE || p.to === PARTIAL_DATE;

// Mensaje en español del aviso local; el backend devuelve los mismos casos como 422.
function priceIssueMessage(issue: PriceIssue, prices: readonly PriceForm[]): string {
  if (issue.type === 'price_overlap') return 'Dos precios se superponen.';
  const prefix = issue.index !== undefined ? `Precio ${issue.index + 1}: ` : '';
  if (issue.type === 'slot') {
    return issue.code === 'invalid_slot'
      ? `${prefix}el fin de cada horario debe ser posterior al inicio.`
      : `${prefix}dos horarios se superponen.`;
  }
  const index = issue.index ?? 0;
  const p = prices[index];
  if (p && p.from !== null && p.to !== null && p.from > p.to) {
    return `Precio ${index + 1}: la fecha de inicio es posterior a la de fin.`;
  }
  return `${prefix}cada precio necesita fechas u horarios.`;
}

export type PriceFormErrors = {
  /** Mensaje que bloquea el guardado; null si los precios son válidos. */
  priceError: string | null;
  /** Precio con monto inválido (-1 si no hay). */
  amountErrorIndex: number;
  /** Precios del error mostrado: quedan desplegados aunque se hayan plegado (el solape nombra dos). */
  forcedIndexes: number[];
};

/**
 * Validación local de los condicionados, en el mismo orden que el backend: monto, fechas
 * y después solapes y horarios.
 */
export function priceFormErrors(prices: readonly PriceForm[]): PriceFormErrors {
  const priceAmounts = prices.map((p) => parsePrice(p.amount));
  const amountErrorIndex = prices.length === 0 ? -1 : priceAmounts.findIndex((v) => v === null);
  const dateErrorIndex = prices.findIndex(
    (p) => (p.from !== null && !isValidCalendarDate(p.from)) || (p.to !== null && !isValidCalendarDate(p.to)),
  );
  const priceIssue =
    prices.length === 0
      ? null
      : validatePrices(prices.map((p, i) => ({ amount: priceAmounts[i] ?? '0.00', from: p.from, to: p.to, slots: p.slots })));
  const priceError =
    amountErrorIndex >= 0
      ? `Precio ${amountErrorIndex + 1}: el monto debe ser mayor que 0.`
      : dateErrorIndex >= 0
        ? hasPartialDate(prices[dateErrorIndex])
          ? `Precio ${dateErrorIndex + 1}: completá la fecha o dejala vacía.`
          : `Precio ${dateErrorIndex + 1}: la fecha no es válida.`
        : priceIssue
          ? priceIssueMessage(priceIssue, prices)
          : null;
  const forcedIndexes =
    amountErrorIndex >= 0
      ? [amountErrorIndex]
      : dateErrorIndex >= 0
        ? [dateErrorIndex]
        : (priceIssue?.pair ?? (priceIssue?.index !== undefined ? [priceIssue.index] : []));
  return { priceError, amountErrorIndex, forcedIndexes };
}
