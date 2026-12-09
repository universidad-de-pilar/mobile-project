import { ApiError } from '@/lib/api-error';
import { parseMoney, priceToInput } from '@/lib/money-rules';
import {
  canonicalOptionKey,
  defaultSelections,
  invalidOptionReasonText,
  lineUnitCents,
  selectionLabel,
  validateSelection,
  type OptionGroupRef,
  type OptionSelection,
} from '@/lib/option-rules';

/**
 * Combos (F6): reglas puras compartidas por el backoffice (E2) y el autopedido (E3).
 * Espejan la validación del servidor; el servidor sigue siendo la fuente del cobro.
 */

// Topes del backend (DTO): acotan la estructura y las líneas del pedido.
export const MAX_COMBO_SLOTS = 8;
export const MAX_ITEMS_PER_SLOT = 20;
export const MAX_SLOT_ITEM_QUANTITY = 10;
export const MAX_SLOT_SELECT = 20;

export type ComboKind = 'fixed' | 'choice';
export type ProductType = 'simple' | 'combo';

/** Item de un slot tal como lo devuelve `GET /products` (nombre del hijo resuelto). */
export type ComboSlotItemRef = {
  slot_item_id: string;
  product_id: string;
  name: string;
  quantity: number;
  price_delta: string;
  is_default: boolean;
  sort_order: number;
};

export type ComboSlotRef = {
  slot_id: string;
  name: string;
  kind: ComboKind;
  min_select: number;
  max_select: number;
  sort_order: number;
  items: ComboSlotItemRef[];
};

export type ComboStructureRef = { slots: ComboSlotRef[] };

/** Estructura de escritura: `slot_id`/`slot_item_id` opcionales conservan la identidad (F6-N5). */
export type ComboSlotItemInput = {
  slot_item_id?: string;
  product_id: string;
  quantity: number;
  price_delta: string;
  is_default: boolean;
};

export type ComboSlotInput = {
  slot_id?: string;
  name?: string;
  kind: ComboKind;
  min_select: number;
  max_select: number;
  items: ComboSlotItemInput[];
};

export type ComboStructureInput = { slots: ComboSlotInput[] };

/**
 * Hijo elegido en una línea de pedido: item de un slot de elección (`slot_item_id`) o
 * entrada de un hijo fijo (`slot_id`, solo aporta las opciones de sus modificadores).
 */
export type ComboChildSelection = {
  slot_item_id?: string;
  slot_id?: string;
  options?: OptionSelection[];
};

/** Hijo ya resuelto contra la estructura: es lo que se cobra y lo que se muestra. */
export type ResolvedComboChild = {
  slot_id: string;
  slot_item_id: string;
  product_id: string;
  name: string;
  quantity: number;
  price_delta: string;
  is_default: boolean;
  options: OptionSelection[];
};

export type ChildGroupsLookup = (productId: string) => readonly OptionGroupRef[];

const toCents = (amount: string) => Math.round(Number(amount) * 100);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const integer = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : fallback;

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/**
 * Normalización defensiva de la estructura del producto: descarta un slot sin `slot_id`/`kind`
 * conocido o con mín/máx inválidos, y un item sin `slot_item_id`/`product_id`/nombre. Un slot
 * obligatorio sin items se conserva (la UI lo informa como "sin opciones disponibles", patrón F5).
 */
export function normalizeCombo(raw: unknown): ComboStructureRef | null {
  if (!isRecord(raw) || !Array.isArray(raw.slots)) return null;
  const slots: ComboSlotRef[] = [];
  for (const rawSlot of raw.slots) {
    if (!isRecord(rawSlot)) continue;
    const slot_id = text(rawSlot.slot_id);
    const kind = rawSlot.kind;
    if (!slot_id || (kind !== 'fixed' && kind !== 'choice')) continue;
    const min = rawSlot.min_select;
    const max = rawSlot.max_select;
    if (typeof min !== 'number' || !Number.isInteger(min) || min < 0) continue;
    if (typeof max !== 'number' || !Number.isInteger(max) || max < 1) continue;
    if (min > max) continue;
    const items = Array.isArray(rawSlot.items)
      ? rawSlot.items.flatMap((rawItem): ComboSlotItemRef[] => {
          if (!isRecord(rawItem)) return [];
          const slot_item_id = text(rawItem.slot_item_id);
          const product_id = text(rawItem.product_id);
          const name = text(rawItem.name);
          if (!slot_item_id || !product_id || !name) return [];
          const price_delta = text(rawItem.price_delta);
          return [{
            slot_item_id,
            product_id,
            name,
            quantity: integer(rawItem.quantity, 1, MAX_SLOT_ITEM_QUANTITY, 1),
            price_delta: price_delta !== null && parseMoney(price_delta) !== null ? price_delta : '0.00',
            is_default: rawItem.is_default === true,
            sort_order: integer(rawItem.sort_order, 0, Number.MAX_SAFE_INTEGER, 0),
          }];
        })
      : [];
    slots.push({
      slot_id,
      name: text(rawSlot.name) ?? '',
      kind,
      min_select: min,
      max_select: max,
      sort_order: integer(rawSlot.sort_order, 0, Number.MAX_SAFE_INTEGER, 0),
      items,
    });
  }
  return slots.length > 0 ? { slots } : null;
}

/** Hijos resueltos en el orden canónico del servidor (slots y luego items). */
export function resolveComboChildren(
  combo: ComboStructureRef,
  children: readonly ComboChildSelection[],
): ResolvedComboChild[] {
  const byItem = new Map<string, ComboChildSelection>();
  const bySlot = new Map<string, ComboChildSelection>();
  for (const child of children) {
    if (child.slot_item_id) byItem.set(child.slot_item_id, child);
    else if (child.slot_id) bySlot.set(child.slot_id, child);
  }
  const resolved: ResolvedComboChild[] = [];
  for (const slot of combo.slots) {
    if (slot.kind === 'fixed') {
      const item = slot.items[0];
      if (!item) continue;
      resolved.push({ ...item, slot_id: slot.slot_id, options: bySlot.get(slot.slot_id)?.options ?? [] });
      continue;
    }
    for (const item of slot.items) {
      const chosen = byItem.get(item.slot_item_id);
      if (!chosen) continue;
      resolved.push({ ...item, slot_id: slot.slot_id, options: chosen.options ?? [] });
    }
  }
  return resolved;
}

/**
 * Recargo en centavos de los hijos: recargo del item × su cantidad más los deltas de las
 * opciones del hijo (por unidad del hijo). El precio base del hijo NO se cobra.
 */
export function comboChildrenCents(
  combo: ComboStructureRef,
  children: readonly ComboChildSelection[],
  groupsOf: ChildGroupsLookup,
): number {
  return resolveComboChildren(combo, children).reduce((sum, child) => {
    const item = toCents(child.price_delta) * child.quantity;
    const options = lineUnitCents(0, groupsOf(child.product_id), child.options) * child.quantity;
    return sum + item + options;
  }, 0);
}

/** Unitario del combo en centavos: precio vigente más los recargos de los hijos. */
export function comboUnitCents(
  baseCents: number,
  combo: ComboStructureRef,
  children: readonly ComboChildSelection[],
  groupsOf: ChildGroupsLookup,
): number {
  return baseCents + comboChildrenCents(combo, children, groupsOf);
}

/** Clave canónica de los hijos: mismos items de elección y entradas de hijo fijo con sus opciones. */
export function canonicalChildrenKey(children: readonly ComboChildSelection[]): string {
  return [...children]
    .map((child) => {
      const id = child.slot_item_id ? `i:${child.slot_item_id}` : `s:${child.slot_id ?? ''}`;
      const options = child.options && child.options.length > 0 ? `(${canonicalOptionKey(child.options)})` : '';
      return `${id}${options}`;
    })
    .sort()
    .join(',');
}

export type ComboSelectionIssueReason =
  | 'slot_item_not_found'
  | 'slot_item_not_assigned'
  | 'slot_missing'
  | 'slot_selection_min'
  | 'slot_selection_max'
  | 'slot_item_duplicated'
  | 'slot_not_found'
  | 'slot_duplicated'
  | 'slot_invalid'
  | 'group_missing'
  | 'selection_min'
  | 'selection_max'
  | 'option_unknown'
  | 'option_inactive'
  | 'option_duplicated'
  | 'quantity_range';

export type ComboSelectionIssue = {
  slot_id?: string;
  slot_item_id?: string;
  product_id?: string;
  group_id?: string;
  option_id?: string;
  reason: ComboSelectionIssueReason;
};

/**
 * Validación espejo de `placeOrder`: pertenencia de cada item al combo, sin repetidos,
 * mín/máx por slot de elección, entrada de hijo fijo por `slot_id` y opciones de cada hijo
 * contra sus grupos F5 (un hijo fijo con grupo obligatorio sin entrada queda bloqueado).
 */
export function validateComboSelection(
  combo: ComboStructureRef,
  children: readonly ComboChildSelection[],
  groupsOf: ChildGroupsLookup,
): ComboSelectionIssue[] {
  const issues: ComboSelectionIssue[] = [];
  const choiceItems = new Map<string, { slot: ComboSlotRef; item: ComboSlotItemRef }>();
  const fixedSlots = new Map<string, ComboSlotRef>();
  // Todo item del combo: distingue un id ajeno (`not_found`) de uno que no es de un slot de elección.
  const allItems = new Map<string, ComboSlotRef>();
  for (const slot of combo.slots) {
    for (const item of slot.items) allItems.set(item.slot_item_id, slot);
    if (slot.kind === 'fixed') fixedSlots.set(slot.slot_id, slot);
    else for (const item of slot.items) choiceItems.set(item.slot_item_id, { slot, item });
  }

  const seenItems = new Set<string>();
  const seenSlots = new Set<string>();
  const selectedPerSlot = new Map<string, number>();
  const configuredFixed = new Set<string>();

  for (const child of children) {
    const hasItem = Boolean(child.slot_item_id);
    const hasSlot = Boolean(child.slot_id);
    if (hasItem === hasSlot) {
      // La UI nunca arma una entrada así; el servidor la rechaza como error de forma.
      issues.push({ reason: 'slot_invalid', slot_item_id: child.slot_item_id, slot_id: child.slot_id });
      continue;
    }
    if (child.slot_item_id) {
      const found = choiceItems.get(child.slot_item_id);
      if (!found) {
        const owner = allItems.get(child.slot_item_id);
        issues.push(
          owner
            ? { reason: 'slot_item_not_assigned', slot_item_id: child.slot_item_id, slot_id: owner.slot_id }
            : { reason: 'slot_item_not_found', slot_item_id: child.slot_item_id },
        );
        continue;
      }
      if (seenItems.has(child.slot_item_id)) {
        issues.push({ reason: 'slot_item_duplicated', slot_item_id: child.slot_item_id, slot_id: found.slot.slot_id });
        continue;
      }
      seenItems.add(child.slot_item_id);
      selectedPerSlot.set(found.slot.slot_id, (selectedPerSlot.get(found.slot.slot_id) ?? 0) + 1);
      for (const issue of validateSelection(groupsOf(found.item.product_id), child.options ?? [])) {
        issues.push({ ...issue, slot_id: found.slot.slot_id, slot_item_id: found.item.slot_item_id, product_id: found.item.product_id });
      }
      continue;
    }
    const slot = fixedSlots.get(child.slot_id!);
    if (!slot) {
      issues.push({ reason: 'slot_not_found', slot_id: child.slot_id });
      continue;
    }
    if (seenSlots.has(child.slot_id!)) {
      issues.push({ reason: 'slot_duplicated', slot_id: child.slot_id });
      continue;
    }
    seenSlots.add(child.slot_id!);
    configuredFixed.add(child.slot_id!);
    const item = slot.items[0];
    if (item) {
      for (const issue of validateSelection(groupsOf(item.product_id), child.options ?? [])) {
        issues.push({ ...issue, slot_id: slot.slot_id, slot_item_id: item.slot_item_id, product_id: item.product_id });
      }
    }
  }

  for (const slot of combo.slots) {
    if (slot.kind === 'fixed') {
      const item = slot.items[0];
      if (!item || configuredFixed.has(slot.slot_id)) continue;
      const required = groupsOf(item.product_id).filter((group) => group.min_select >= 1);
      if (required.length > 0) {
        issues.push({
          reason: 'group_missing',
          slot_id: slot.slot_id,
          slot_item_id: item.slot_item_id,
          product_id: item.product_id,
          group_id: required[0].group_id,
        });
      }
      continue;
    }
    const count = selectedPerSlot.get(slot.slot_id) ?? 0;
    if (count === 0 && slot.min_select >= 1) issues.push({ reason: 'slot_missing', slot_id: slot.slot_id });
    else if (count < slot.min_select) issues.push({ reason: 'slot_selection_min', slot_id: slot.slot_id });
    else if (count > slot.max_select) issues.push({ reason: 'slot_selection_max', slot_id: slot.slot_id });
  }
  return issues;
}

/** Mensaje bloqueante de la hoja del combo; null si la selección es válida. */
export function comboSelectionErrorMessage(
  combo: ComboStructureRef,
  children: readonly ComboChildSelection[],
  groupsOf: ChildGroupsLookup,
): string | null {
  const [issue] = validateComboSelection(combo, children, groupsOf);
  if (!issue) return null;
  const slot = issue.slot_id ? combo.slots.find((candidate) => candidate.slot_id === issue.slot_id) : undefined;
  const slotName = slot?.name ?? 'el combo';
  if (issue.reason === 'slot_missing') return `Elegí una opción en «${slotName}».`;
  if (issue.reason === 'slot_selection_min') return `Elegí al menos ${slot?.min_select ?? 1} opciones en «${slotName}».`;
  if (issue.reason === 'slot_selection_max') return `Elegí hasta ${slot?.max_select ?? 1} opciones en «${slotName}».`;
  if (issue.reason === 'slot_item_duplicated') return `Hay un componente repetido en «${slotName}».`;
  if (issue.reason === 'slot_not_found' || issue.reason === 'slot_duplicated') {
    return 'La composición del combo cambió: volvé a abrir la configuración.';
  }
  if (issue.reason === 'slot_item_not_found') return 'Un componente del combo ya no existe: volvé a elegirlo.';
  if (issue.reason === 'slot_item_not_assigned') return 'Un componente elegido no pertenece a este combo: volvé a elegirlo.';
  if (issue.reason === 'slot_invalid') return 'Revisá los componentes elegidos del combo.';
  const child = issue.product_id
    ? resolveComboChildren(combo, children).find((resolved) => resolved.product_id === issue.product_id)
    : undefined;
  const childName = child?.name ? `«${child.name}»` : 'un componente';
  const group = issue.group_id
    ? groupsOf(issue.product_id ?? '').find((candidate) => candidate.group_id === issue.group_id)
    : undefined;
  const groupName = group?.name ? `«${group.name}»` : 'un grupo obligatorio';
  if (issue.reason === 'group_missing') return `${childName} pide elegir una opción en ${groupName}.`;
  if (issue.reason === 'selection_min') return `${childName} pide al menos ${group?.min_select ?? 1} opciones en ${groupName}.`;
  if (issue.reason === 'selection_max') return `${childName} admite hasta ${group?.max_select ?? 1} opciones en ${groupName}.`;
  if (issue.reason === 'option_inactive') return `Una opción de ${childName} ya no está disponible.`;
  if (issue.reason === 'quantity_range') return `La cantidad de una opción de ${childName} está fuera de rango.`;
  if (issue.reason === 'option_duplicated') return `Hay una opción repetida en ${childName}.`;
  return `Revisá las opciones de ${childName}.`;
}

const COMBO_API_REASONS = new Set([
  'slot_item_not_found',
  'slot_item_not_assigned',
  'slot_missing',
  'slot_selection_min',
  'slot_selection_max',
  'slot_item_duplicated',
  'slot_not_found',
  'slot_duplicated',
]);

/**
 * Mensaje de los errores del servidor propios de combos: 400 `INVALID_OPTIONS` con una razón
 * de slot/hijo y 409 `child_unavailable`, que nombra el componente bloqueante cuando el
 * servidor lo informa. `childNames` permite resolver `child_product_id` a su nombre.
 * Null si el error no es de combo.
 */
export function comboErrorMessage(
  error: unknown,
  childNames?: ReadonlyMap<string, string>,
): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code === 'PRODUCTS_UNAVAILABLE' && error.unavailableReasons.includes('child_unavailable')) {
    const detail = error.details.find((candidate) => candidate.reason === 'child_unavailable');
    const combo = detail?.name ?? error.unavailableNames[0];
    const child = detail?.child_name;
    if (combo && child) return `El combo «${combo}» tiene un componente que ya no está disponible: ${child}. Revisá la orden.`;
    if (combo) return `El combo «${combo}» tiene un componente que ya no está disponible. Revisá la orden.`;
    return 'Un componente de un combo ya no está disponible. Revisá la orden.';
  }
  if (error.code !== 'INVALID_OPTIONS') return null;
  // Contexto de combo: una razón propia de slot o un detalle con línea/hijo de combo.
  const detail = error.details.find(
    (candidate) =>
      candidate.reason !== undefined &&
      (COMBO_API_REASONS.has(candidate.reason) ||
        candidate.slot_id !== undefined ||
        candidate.child_index !== undefined ||
        candidate.child_product_id !== undefined),
  );
  if (!detail?.reason) return null;
  const reason = invalidOptionReasonText(detail.reason);
  const line = detail.line_index !== undefined ? `Línea ${detail.line_index + 1}` : null;
  // El nombre del hijo puede venir en el detalle o resolverse por `child_product_id`.
  const childName =
    detail.child_name ?? (detail.child_product_id ? childNames?.get(detail.child_product_id) : undefined);
  const child = childName ?? (detail.child_index !== undefined ? `componente ${detail.child_index + 1}` : null);
  const where = [line, child].filter(Boolean).join(', ');
  if (reason) return where ? `${where}: ${reason}.` : `Revisá el combo: ${reason}.`;
  return where ? `${where}: la selección del combo no es válida.` : 'Revisá el combo.';
}

/** El combo muestra "Desde" si algún item de elección tiene recargo o si lleva una variante F5. */
export function comboHasPremium(combo: ComboStructureRef, groups: readonly OptionGroupRef[] = []): boolean {
  return (
    groups.some((group) => group.kind === 'variant') ||
    combo.slots.some(
      (slot) => slot.kind === 'choice' && slot.items.some((item) => toCents(item.price_delta) > 0),
    )
  );
}

/** Etiqueta corta de la configuración para el resumen: «Papas grandes · Gaseosa · Cheddar». */
export function comboChildrenLabel(
  combo: ComboStructureRef,
  children: readonly ComboChildSelection[],
  groupsOf: ChildGroupsLookup,
): string {
  return resolveComboChildren(combo, children)
    .map((child) => {
      const base = child.quantity > 1 ? `${child.name} ×${child.quantity}` : child.name;
      const options = selectionLabel(groupsOf(child.product_id), child.options);
      return options ? `${base} (${options})` : base;
    })
    .join(' · ');
}

/**
 * Hijos preseleccionados al abrir la hoja: el default de cada slot de elección y, si el slot
 * es obligatorio y no tiene default, el primero (espejo de `defaultSelection`); los hijos fijos
 * aportan las opciones por defecto de sus grupos. Los slots opcionales arrancan vacíos.
 */
export function defaultComboChildren(combo: ComboStructureRef, groupsOf: ChildGroupsLookup): ComboChildSelection[] {
  const children: ComboChildSelection[] = [];
  for (const slot of combo.slots) {
    if (slot.kind === 'fixed') {
      const item = slot.items[0];
      if (!item) continue;
      const options = defaultSelections(groupsOf(item.product_id));
      if (options.length > 0) children.push({ slot_id: slot.slot_id, options });
      continue;
    }
    const defaults = slot.items.filter((item) => item.is_default).slice(0, 1);
    const picked = defaults.length > 0 ? [...defaults] : slot.min_select >= 1 && slot.items[0] ? [slot.items[0]] : [];
    const wanted = Math.min(slot.min_select, slot.max_select, slot.items.length);
    for (const item of slot.items) {
      if (picked.length >= wanted) break;
      if (!picked.includes(item)) picked.push(item);
    }
    for (const item of picked) {
      const options = defaultSelections(groupsOf(item.product_id));
      children.push({ slot_item_id: item.slot_item_id, ...(options.length > 0 ? { options } : {}) });
    }
  }
  return children;
}

/**
 * Completa los mínimos de los slots de elección cuando una preselección quedó fuera de horario (D-5):
 * agrega el primer item disponible no elegido hasta cubrir `min_select`, con las opciones por defecto
 * de sus grupos (mismo criterio que `defaultComboChildren`). No quita ni reordena lo ya elegido.
 */
export function completeChoiceMinimums(
  combo: ComboStructureRef,
  children: readonly ComboChildSelection[],
  unavailable: ReadonlySet<string>,
  groupsOf: ChildGroupsLookup,
): ComboChildSelection[] {
  const next = [...children];
  for (const slot of combo.slots) {
    if (slot.kind !== 'choice' || slot.min_select < 1) continue;
    const inSlot = (id: string | undefined) =>
      Boolean(id) && slot.items.some((item) => item.slot_item_id === id);
    let chosen = next.filter((child) => inSlot(child.slot_item_id)).length;
    for (const item of slot.items) {
      if (chosen >= slot.min_select) break;
      if (unavailable.has(item.slot_item_id)) continue;
      if (next.some((child) => child.slot_item_id === item.slot_item_id)) continue;
      const options = defaultSelections(groupsOf(item.product_id));
      next.push({ slot_item_id: item.slot_item_id, ...(options.length > 0 ? { options } : {}) });
      chosen += 1;
    }
  }
  return next;
}

/** Selección de una opción de un slot de elección respetando `max_select` (single = reemplaza). */
export function toggleChoiceItem(
  slot: ComboSlotRef,
  selected: readonly string[],
  slotItemId: string,
): string[] {
  if (selected.includes(slotItemId)) return selected.filter((id) => id !== slotItemId);
  if (slot.max_select <= 1) return [slotItemId];
  if (selected.length >= slot.max_select) return [...selected];
  return [...selected, slotItemId];
}

// --- Editor del combo (borrador del formulario) ---

export type ComboSlotItemDraft = {
  /** Identidad de un item existente; el PATCH la reenvía para no borrarlo (F6-N5). */
  slot_item_id?: string;
  product_id: string;
  /** Nombre del hijo leído del producto; solo lo usa el editor para mostrar el picker. */
  name?: string;
  quantity: number;
  /** Recargo editable como texto (`0,00`). */
  amount: string;
  is_default: boolean;
};

export type ComboSlotDraft = {
  slot_id?: string;
  kind: ComboKind;
  name: string;
  min_select: number;
  max_select: number;
  items: ComboSlotItemDraft[];
};

export type ComboDraft = { slots: ComboSlotDraft[] };

export function comboDraftFrom(combo: ComboStructureRef | null): ComboDraft {
  return {
    slots: (combo?.slots ?? []).map((slot) => ({
      slot_id: slot.slot_id,
      kind: slot.kind,
      name: slot.name,
      min_select: slot.min_select,
      max_select: slot.max_select,
      items: slot.items.map((item) => ({
        slot_item_id: item.slot_item_id,
        product_id: item.product_id,
        name: item.name,
        quantity: item.quantity,
        amount: priceToInput(item.price_delta),
        is_default: item.is_default,
      })),
    })),
  };
}

/** Item vacío para una fila nueva del editor; el producto se elige en el picker. */
export function emptyComboItem(): ComboSlotItemDraft {
  return { product_id: '', quantity: 1, amount: '0,00', is_default: false };
}

/** Índice numérico de un campo de texto; un campo vacío o inválido queda en `fallback`. */
export function intFromInput(text: string, fallback: number): number {
  const digits = text.replace(/[^0-9]/g, '');
  if (digits === '') return fallback;
  const value = Number(digits);
  return Number.isInteger(value) ? value : fallback;
}

export function emptyComboSlot(kind: ComboKind): ComboSlotDraft {
  return kind === 'fixed'
    ? { kind, name: '', min_select: 1, max_select: 1, items: [emptyComboItem()] }
    : { kind, name: '', min_select: 1, max_select: 1, items: [emptyComboItem()] };
}

/** Validación local del editor: topes, cantidades, recargos, nombres y un solo incluido por slot. */
export function comboDraftError(slots: readonly ComboSlotDraft[]): string | null {
  if (slots.length === 0) return 'Agregá al menos un hijo al combo.';
  if (slots.length > MAX_COMBO_SLOTS) return `Un combo admite hasta ${MAX_COMBO_SLOTS} slots.`;
  for (const [index, slot] of slots.entries()) {
    const label = slot.kind === 'fixed' ? `Hijo fijo ${index + 1}` : `Grupo ${index + 1}`;
    if (slot.items.length > MAX_ITEMS_PER_SLOT) return `${label}: admite hasta ${MAX_ITEMS_PER_SLOT} productos.`;
    if (slot.items.length === 0) return `${label}: agregá al menos un producto.`;
    if (slot.kind === 'fixed') {
      if (slot.items.length !== 1) return `${label}: tiene que tener un solo producto.`;
    } else {
      const name = slot.name.trim();
      if (!name) return `${label}: ingresá el nombre.`;
      if (name.length > 80) return `${label}: el nombre admite hasta 80 caracteres.`;
      if (!Number.isInteger(slot.min_select) || slot.min_select < 0 || slot.min_select > MAX_SLOT_SELECT) {
        return `${label}: el mínimo va de 0 a ${MAX_SLOT_SELECT}.`;
      }
      if (!Number.isInteger(slot.max_select) || slot.max_select < 1 || slot.max_select > MAX_SLOT_SELECT) {
        return `${label}: el máximo va de 1 a ${MAX_SLOT_SELECT}.`;
      }
      if (slot.min_select > slot.max_select) return `${label}: el mínimo no puede ser mayor que el máximo.`;
      if (slot.items.filter((item) => item.is_default).length > 1) return `${label}: marcá un solo incluido.`;
    }
    for (const [itemIndex, item] of slot.items.entries()) {
      const itemLabel = `${label}, producto ${itemIndex + 1}`;
      if (!item.product_id) return `${itemLabel}: elegí el producto.`;
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_SLOT_ITEM_QUANTITY) {
        return `${itemLabel}: la cantidad va de 1 a ${MAX_SLOT_ITEM_QUANTITY}.`;
      }
      if (parseMoney(item.amount) === null) return `${itemLabel}: el recargo no es válido.`;
    }
  }
  return null;
}

/** Cuerpo de escritura: el orden del arreglo es el `sort_order` y la identidad viaja cuando existe. */
export function toComboStructureInput(slots: readonly ComboSlotDraft[]): ComboStructureInput {
  return {
    slots: slots.map((slot) => ({
      ...(slot.slot_id ? { slot_id: slot.slot_id } : {}),
      ...(slot.kind === 'choice' ? { name: slot.name.trim() } : {}),
      kind: slot.kind,
      min_select: slot.kind === 'fixed' ? 1 : slot.min_select,
      max_select: slot.kind === 'fixed' ? 1 : slot.max_select,
      items: slot.items.map((item) => ({
        ...(item.slot_item_id ? { slot_item_id: item.slot_item_id } : {}),
        product_id: item.product_id,
        quantity: item.quantity,
        price_delta: parseMoney(item.amount) ?? '0.00',
        // El fijo siempre es su propio incluido; en los de elección lo marca el editor.
        is_default: slot.kind === 'fixed' ? true : item.is_default,
      })),
    })),
  };
}
