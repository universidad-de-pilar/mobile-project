import { ApiError } from '@/lib/api-error';
import { formatPrice } from '@/lib/format-price';
import { parseMoney, priceToInput } from '@/lib/money-rules';

/**
 * Grupos de opciones (F5): reglas puras compartidas por el backoffice (E2) y el autopedido
 * (E3). Espejan la validación del servidor; el servidor sigue siendo la fuente del cobro.
 */

export const MAX_OPTIONS_PER_GROUP = 20;
export const MAX_GROUPS_PER_PRODUCT = 10;
export const MAX_OPTION_QUANTITY = 10;

export type OptionKind = 'variant' | 'modifier';
export type OptionSelectionType = 'single' | 'multiple';

/** Opción tal como la devuelve la API; en el backoffice trae `is_active`. */
export type OptionRef = {
  option_id: string;
  name: string;
  price_delta: string;
  is_default?: boolean;
  max_quantity?: number;
  is_active?: boolean;
  sort_order?: number;
};

/** Grupo asignado a un producto o del catálogo público; sin timestamps. */
export type OptionGroupRef = {
  group_id: string;
  name: string;
  kind: OptionKind;
  selection_type: OptionSelectionType;
  min_select: number;
  max_select: number;
  options: OptionRef[];
};

/** Opción elegida en una línea: cantidad por unidad del producto. */
export type OptionSelection = { option_id: string; quantity: number };

/** Clave canónica de una configuración: mismo conjunto de opciones y cantidades. */
export function canonicalOptionKey(options: readonly OptionSelection[]): string {
  return [...options]
    .map((option) => `${option.option_id}:${option.quantity}`)
    .sort()
    .join(',');
}

export const optionDeltaCents = (option: OptionRef): number => Math.round(Number(option.price_delta) * 100);

/** Opciones que se pueden ofrecer: las inactivas siguen asignadas pero el servidor las rechaza. */
export const activeOptions = (group: OptionGroupRef): OptionRef[] =>
  group.options.filter((option) => option.is_active !== false);

/**
 * Pre-selección al abrir una hoja: el default activo del grupo. Si el grupo exige elegir
 * (min_select >= 1, incluida la variante) y no hay default, se marca la primera activa.
 * Un grupo opcional sin default arranca vacío para no sumar un recargo que nadie pidió.
 */
export function defaultSelection(group: OptionGroupRef): OptionSelection[] {
  const options = activeOptions(group);
  if (options.length === 0) return [];
  const preferred = options.find((option) => option.is_default) ?? (group.min_select >= 1 ? options[0] : null);
  return preferred ? [{ option_id: preferred.option_id, quantity: 1 }] : [];
}

/** Selección inicial de la hoja: los defaults de todos los grupos, en el orden del servidor. */
export const defaultSelections = (groups: readonly OptionGroupRef[]): OptionSelection[] =>
  groups.flatMap((group) => defaultSelection(group));

/** F5-N3: con un grupo de variantes el precio base es un mínimo, se muestra "desde". */
export const hasVariantGroup = (groups: readonly OptionGroupRef[]): boolean =>
  groups.some((group) => group.kind === 'variant');

/** Grupo al que pertenece una opción; null si no está entre los grupos dados. */
export function groupOfOption(groups: readonly OptionGroupRef[], optionId: string): OptionGroupRef | null {
  return groups.find((group) => group.options.some((option) => option.option_id === optionId)) ?? null;
}

export function selectionFor(selections: readonly OptionSelection[], group: OptionGroupRef): OptionSelection[] {
  const ids = new Set(group.options.map((option) => option.option_id));
  return selections.filter((selection) => ids.has(selection.option_id));
}

/**
 * Alterna una opción dentro de la hoja: en un grupo de selección única reemplaza a la
 * anterior; en múltiple agrega hasta `max_select` y después ignora el toque.
 */
export function toggleOption(
  groups: readonly OptionGroupRef[],
  selections: readonly OptionSelection[],
  optionId: string,
): OptionSelection[] {
  const group = groupOfOption(groups, optionId);
  if (!group) return [...selections];
  const own = selectionFor(selections, group);
  const rest = selections.filter((selection) => !own.some((chosen) => chosen.option_id === selection.option_id));
  const already = own.find((selection) => selection.option_id === optionId);
  if (already) return [...rest, ...own.filter((selection) => selection.option_id !== optionId)];
  if (group.selection_type === 'single' || own.length >= group.max_select) {
    return group.selection_type === 'single' ? [...rest, { option_id: optionId, quantity: 1 }] : [...selections];
  }
  return [...selections, { option_id: optionId, quantity: 1 }];
}

/** Cantidad de una opción cuantificable, acotada a 1..max_quantity. */
export function setOptionQuantity(
  groups: readonly OptionGroupRef[],
  selections: readonly OptionSelection[],
  optionId: string,
  quantity: number,
): OptionSelection[] {
  const option = groups.flatMap((group) => group.options).find((candidate) => candidate.option_id === optionId);
  if (!option) return [...selections];
  const max = Math.min(option.max_quantity ?? 1, MAX_OPTION_QUANTITY);
  const value = Math.min(Math.max(Math.round(quantity), 1), max);
  return selections.map((selection) => (selection.option_id === optionId ? { ...selection, quantity: value } : selection));
}

export type SelectionIssueReason =
  | 'group_missing'
  | 'selection_min'
  | 'selection_max'
  | 'option_unknown'
  | 'option_inactive'
  | 'option_duplicated'
  | 'quantity_range';

export type SelectionIssue = {
  group_id?: string;
  option_id?: string;
  reason: SelectionIssueReason;
};

/**
 * Validación espejo del servidor: pertenencia, obligatorio (min_select), mínimo, máximo,
 * cantidad por `max_quantity` y opciones repetidas.
 */
export function validateSelection(
  groups: readonly OptionGroupRef[],
  selections: readonly OptionSelection[],
): SelectionIssue[] {
  const issues: SelectionIssue[] = [];
  const optionById = new Map<string, OptionRef>();
  for (const group of groups) {
    for (const option of group.options) optionById.set(option.option_id, option);
  }

  const seen = new Set<string>();
  for (const selection of selections) {
    if (seen.has(selection.option_id)) {
      issues.push({ option_id: selection.option_id, reason: 'option_duplicated' });
      continue;
    }
    seen.add(selection.option_id);
    const option = optionById.get(selection.option_id);
    if (!option) {
      issues.push({ option_id: selection.option_id, reason: 'option_unknown' });
      continue;
    }
    if (option.is_active === false) {
      issues.push({ option_id: selection.option_id, reason: 'option_inactive' });
      continue;
    }
    const max = Math.min(option.max_quantity ?? 1, MAX_OPTION_QUANTITY);
    if (!Number.isInteger(selection.quantity) || selection.quantity < 1 || selection.quantity > max) {
      issues.push({ option_id: selection.option_id, reason: 'quantity_range' });
    }
  }

  for (const group of groups) {
    const count = selectionFor(selections, group).length;
    if (count === 0 && group.min_select >= 1) {
      issues.push({ group_id: group.group_id, reason: 'group_missing' });
    } else if (count < group.min_select) {
      issues.push({ group_id: group.group_id, reason: 'selection_min' });
    } else if (count > group.max_select) {
      issues.push({ group_id: group.group_id, reason: 'selection_max' });
    }
  }
  return issues;
}

/** Mensaje bloqueante de la hoja de selección; null si la selección es válida. */
export function selectionErrorMessage(
  groups: readonly OptionGroupRef[],
  selections: readonly OptionSelection[],
): string | null {
  const [issue] = validateSelection(groups, selections);
  if (!issue) return null;
  if (issue.group_id) {
    const group = groups.find((candidate) => candidate.group_id === issue.group_id);
    const name = group?.name ?? 'el grupo';
    if (issue.reason === 'group_missing') return `Elegí una opción en «${name}».`;
    if (issue.reason === 'selection_min') return `Elegí al menos ${group?.min_select ?? 1} opciones en «${name}».`;
    return `Elegí hasta ${group?.max_select ?? 1} opciones en «${name}».`;
  }
  const option = groups.flatMap((group) => group.options).find((candidate) => candidate.option_id === issue.option_id);
  const name = option?.name ?? 'una opción';
  if (issue.reason === 'option_inactive') return `«${name}» ya no está disponible.`;
  if (issue.reason === 'quantity_range') {
    return `«${name}» admite hasta ${Math.min(option?.max_quantity ?? 1, MAX_OPTION_QUANTITY)}.`;
  }
  if (issue.reason === 'option_duplicated') return `«${name}» está repetida.`;
  return 'Una de las opciones ya no está disponible.';
}

/**
 * Precio unitario de la línea en centavos: base más el recargo de cada opción elegida
 * (delta × cantidad por unidad). El servidor recalcula igual (RNF-001).
 */
export function lineUnitCents(
  baseCents: number,
  groups: readonly OptionGroupRef[],
  selections: readonly OptionSelection[],
): number {
  const optionById = new Map<string, OptionRef>();
  for (const group of groups) for (const option of group.options) optionById.set(option.option_id, option);
  const deltas = selections.reduce((sum, selection) => {
    const option = optionById.get(selection.option_id);
    return option ? sum + optionDeltaCents(option) * selection.quantity : sum;
  }, 0);
  return baseCents + deltas;
}

/** Monto decimal que congela la línea del alta de órdenes. */
export const lineUnitPrice = (basePrice: string, groups: readonly OptionGroupRef[], selections: readonly OptionSelection[]): string =>
  (lineUnitCents(Math.round(Number(basePrice) * 100), groups, selections) / 100).toFixed(2);

/** Etiqueta breve de una configuración para el resumen: «Grande · Queso extra ×2». */
export function selectionLabel(groups: readonly OptionGroupRef[], selections: readonly OptionSelection[]): string {
  const optionById = new Map<string, OptionRef>();
  for (const group of groups) for (const option of group.options) optionById.set(option.option_id, option);
  return selections
    .map((selection) => {
      const option = optionById.get(selection.option_id);
      if (!option) return null;
      return selection.quantity > 1 ? `${option.name} ×${selection.quantity}` : option.name;
    })
    .filter((label): label is string => label !== null)
    .join(' · ');
}

/** Texto corto de la regla del grupo: obligatorio u opcional y cuántas opciones admite. */
export function groupHint(group: OptionGroupRef): string {
  const required = group.min_select >= 1;
  if (group.max_select === 1) return required ? 'Elegí una' : 'Opcional';
  return required ? `Elegí de ${group.min_select} a ${group.max_select}` : `Hasta ${group.max_select}`;
}

/** Un producto admite hasta 10 grupos y un solo grupo de variantes (F5-N4). */
export function productGroupsError(groupIds: readonly string[], groups: readonly OptionGroupRef[]): string | null {
  if (groupIds.length > MAX_GROUPS_PER_PRODUCT) return `Un producto admite hasta ${MAX_GROUPS_PER_PRODUCT} grupos.`;
  const byId = new Map(groups.map((group) => [group.group_id, group]));
  const variants = groupIds.filter((groupId) => byId.get(groupId)?.kind === 'variant');
  if (variants.length > 1) return 'Un producto admite un solo grupo de variantes.';
  return null;
}

/**
 * Grupos obligatorios que hoy no se pueden elegir: sin opciones activas o con menos activas
 * que `min_select`. El producto queda imposible de pedir hasta que se arregle el grupo (F5-D-6).
 */
export function unpickableRequiredGroups(groups: readonly OptionGroupRef[]): OptionGroupRef[] {
  return groups.filter((group) => group.min_select >= 1 && activeOptions(group).length < group.min_select);
}

/** Aviso no bloqueante del editor de producto; null si todos los grupos obligatorios se pueden elegir. */
export function requiredGroupsWarning(groups: readonly OptionGroupRef[]): string | null {
  const blocked = unpickableRequiredGroups(groups);
  if (blocked.length === 0) return null;
  const names = blocked.map((group) => `«${group.name}»`).join(', ');
  return blocked.length === 1
    ? `${names} es obligatorio y no tiene opciones activas suficientes: el producto no se va a poder pedir.`
    : `${names} son obligatorios y no tienen opciones activas suficientes: el producto no se va a poder pedir.`;
}

/**
 * Deja las líneas cuya configuración sigue siendo válida contra el catálogo vigente: si un
 * grupo se desasignó o una opción se desactivó, la línea ya no se puede pedir (409).
 * Las líneas sin opciones quedan: su disponibilidad la evalúa `keepOrderable`.
 */
export function keepValidConfigurations<L extends { productId: string; options: OptionSelection[] }>(
  lines: L[],
  products: readonly { product_id: string; option_groups?: readonly OptionGroupRef[] }[],
): L[] {
  const byId = new Map(products.map((product) => [product.product_id, product]));
  return lines.filter((line) => {
    const product = byId.get(line.productId);
    if (!product || line.options.length === 0) return true;
    return validateSelection(product.option_groups ?? [], line.options).length === 0;
  });
}

/** Filas del detalle de pedido: las opciones van indentadas bajo su producto. */
export type OrderLine = {
  line_number: number;
  /** `product` (o ausente, como en pedidos viejos), `option` o `combo_child`. */
  line_type?: 'product' | 'option' | 'combo_child';
  parent_line_number?: number | null;
  group_name?: string | null;
  product_name: string;
  quantity: number;
  line_total: string;
};

export type OrderRow = {
  line_number: number;
  /** 0 = producto; 1 = opción del producto o hijo de combo; 2 = opción de un hijo de combo. */
  depth: 0 | 1 | 2;
  label: string;
  quantity: number;
  line_total: string;
};

export function orderRows(lines: readonly OrderLine[]): OrderRow[] {
  const typeByLine = new Map(lines.map((line) => [line.line_number, line.line_type ?? 'product']));
  return lines.map((line) => {
    const type = line.line_type ?? 'product';
    // Sin line_type (pedido viejo) la línea es de producto; la hija siempre trae padre.
    const child = type === 'option' || type === 'combo_child' || line.parent_line_number != null;
    // Combo -> hijo (profundidad 1) -> opción del hijo (profundidad 2).
    const depth: 0 | 1 | 2 =
      type === 'combo_child'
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
      line_total: line.line_total,
    };
  });
}

// --- Editor de grupos (alta y edición) ---

/** Opción en edición: el monto se escribe como texto (`1.500,50`). */
export type OptionDraft = {
  /** Identidad de una opción existente; el PATCH la reenvía para no borrarla (F5-N6). */
  option_id?: string;
  /** Clave solo del cliente para una opción nueva (fila y plegado); no viaja al servidor. */
  key?: string;
  name: string;
  amount: string;
  is_default: boolean;
  max_quantity: number;
  is_active: boolean;
};

export type OptionGroupDraft = {
  name: string;
  kind: OptionKind;
  selection_type: OptionSelectionType;
  min_select: number;
  max_select: number;
  options: OptionDraft[];
};

export type OptionGroupInput = {
  name: string;
  kind: OptionKind;
  selection_type: OptionSelectionType;
  min_select: number;
  max_select: number;
  options: {
    option_id?: string;
    name: string;
    price_delta: string;
    is_default: boolean;
    max_quantity: number;
    is_active: boolean;
  }[];
};

/** Borrador del editor a partir del grupo guardado (montos con coma decimal). */
export function groupDraftFrom(group: OptionGroupRef): OptionGroupDraft {
  return {
    name: group.name,
    kind: group.kind,
    selection_type: group.selection_type,
    min_select: group.min_select,
    max_select: group.max_select,
    options: group.options.map((option) => ({
      option_id: option.option_id,
      name: option.name,
      amount: priceToInput(option.price_delta),
      is_default: option.is_default === true,
      max_quantity: option.max_quantity ?? 1,
      is_active: option.is_active !== false,
    })),
  };
}

export function emptyOptionDraft(): OptionDraft {
  return { name: '', amount: '0,00', is_default: false, max_quantity: 1, is_active: true };
}

/** El grupo se guarda completo: el orden del arreglo es el `sort_order` y `is_active` viaja siempre. */
export function toOptionGroupInput(draft: OptionGroupDraft): OptionGroupInput {
  // La variante siempre viaja con sus reglas fijas, aunque el borrador tenga otra cosa.
  const rules = draft.kind === 'variant' ? VARIANT_RULES : draft;
  return {
    name: draft.name.trim(),
    kind: draft.kind,
    selection_type: rules.selection_type,
    min_select: rules.min_select,
    max_select: rules.max_select,
    options: draft.options.map((option) => ({
      ...(option.option_id ? { option_id: option.option_id } : {}),
      name: option.name.trim(),
      price_delta: parseMoney(option.amount) ?? '0.00',
      is_default: option.is_default,
      max_quantity: option.max_quantity,
      // Reenviar siempre: sin is_active el servidor reactiva la opción (F5-N6).
      is_active: option.is_active,
    })),
  };
}

function groupNameError(draft: OptionGroupDraft): string | null {
  const name = draft.name.trim();
  if (!name) return 'Ingresá el nombre del grupo.';
  if (name.length > 80) return 'El nombre admite hasta 80 caracteres.';
  return null;
}

function groupSelectError(draft: OptionGroupDraft): string | null {
  if (!Number.isInteger(draft.min_select) || draft.min_select < 0 || draft.min_select > MAX_OPTIONS_PER_GROUP) {
    return `El mínimo va de 0 a ${MAX_OPTIONS_PER_GROUP}.`;
  }
  if (!Number.isInteger(draft.max_select) || draft.max_select < 1 || draft.max_select > MAX_OPTIONS_PER_GROUP) {
    return `El máximo va de 1 a ${MAX_OPTIONS_PER_GROUP}.`;
  }
  if (draft.min_select > draft.max_select) return 'El mínimo no puede ser mayor que el máximo.';
  if (draft.kind === 'variant') return null;
  if (draft.selection_type === 'single' && draft.max_select !== 1) {
    return 'Con selección única, el máximo es 1.';
  }
  return null;
}

/** Error de una opción del borrador (nombre, recargo, cantidad máxima); null si es válida. */
export function optionDraftError(option: OptionDraft, index: number): string | null {
  const label = `Opción ${index + 1}`;
  const optionName = option.name.trim();
  if (!optionName) return `${label}: ingresá el nombre.`;
  if (optionName.length > 80) return `${label}: el nombre admite hasta 80 caracteres.`;
  if (parseMoney(option.amount) === null) return `${label}: el recargo no es válido.`;
  if (!Number.isInteger(option.max_quantity) || option.max_quantity < 1 || option.max_quantity > MAX_OPTION_QUANTITY) {
    return `${label}: la cantidad máxima va de 1 a ${MAX_OPTION_QUANTITY}.`;
  }
  return null;
}

/** Primera opción con error (para mostrarla abierta); null si todas son válidas. */
export function optionDraftErrorIndex(draft: OptionGroupDraft): number | null {
  const index = draft.options.findIndex((option, i) => optionDraftError(option, i) !== null);
  return index < 0 ? null : index;
}

/** Error de las reglas del grupo (nombre, mínimo, máximo, selección); null si son válidas. */
export function groupRulesError(draft: OptionGroupDraft): string | null {
  return groupNameError(draft) ?? groupSelectError(draft);
}

/**
 * Revisa el borrador antes de guardar. Repite los 400/422 del servidor para no ir y volver:
 * nombre, cantidad de opciones, un solo predeterminado, mín/máx y las reglas de la variante.
 */
export function groupDraftError(draft: OptionGroupDraft): string | null {
  const nameError = groupNameError(draft);
  if (nameError) return nameError;
  if (draft.options.length > MAX_OPTIONS_PER_GROUP) {
    return `Un grupo admite hasta ${MAX_OPTIONS_PER_GROUP} opciones.`;
  }
  if (draft.options.filter((option) => option.is_default).length > 1) {
    return 'Marcá una sola opción predeterminada.';
  }
  for (const [index, option] of draft.options.entries()) {
    const optionError = optionDraftError(option, index);
    if (optionError) return optionError;
  }
  return groupSelectError(draft);
}

/**
 * Hay cambios sin guardar: compara lo que se enviaría al guardar. Un recargo inválido
 * cuenta como cambio (el payload lo mandaría como 0).
 */
export function groupDraftDirty(draft: OptionGroupDraft, saved: OptionGroupDraft): boolean {
  const comparable = (value: OptionGroupDraft) => {
    const input = toOptionGroupInput(value);
    return {
      ...input,
      options: input.options.map((option, index) => ({
        ...option,
        price_delta: parseMoney(value.options[index].amount) ?? `invalid:${value.options[index].amount}`,
      })),
    };
  };
  return JSON.stringify(comparable(draft)) !== JSON.stringify(comparable(saved));
}

/** Resumen de una opción plegada: «+$150 · máx 3 · Predeterminada». */
export function optionSummary(option: OptionDraft): string {
  const amount = parseMoney(option.amount);
  const cents = amount === null ? 0 : Math.round(Number(amount) * 100);
  const parts = [
    cents === 0 ? null : `${cents < 0 ? '-' : '+'}${formatPrice((Math.abs(cents) / 100).toFixed(2))}`,
    option.max_quantity > 1 ? `máx ${option.max_quantity}` : null,
    option.is_default ? 'Predeterminada' : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(' · ') : 'Sin recargo';
}

/** Reglas fijas de la variante: selección única, obligatoria y de a una opción (F5-D-2). */
export const VARIANT_RULES = { selection_type: 'single', min_select: 1, max_select: 1 } as const;

/** Mensaje de los errores del CRUD de grupos y de la asignación en el producto. */
export function optionGroupErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'OPTION_GROUP_NOT_FOUND') return 'El grupo ya no existe.';
    if (error.code === 'OPTION_GROUP_IN_USE') {
      return 'El grupo está asignado a uno o más productos. Quitalo de ellos antes de borrarlo.';
    }
    if (error.code === 'INVALID_OPTION_GROUP') {
      return 'Revisá las reglas del grupo: mínimo, máximo, tipo de selección y opciones predeterminadas.';
    }
    if (error.code === 'VARIANT_GROUP_ALREADY_ASSIGNED') {
      return 'Un producto admite un solo grupo de variantes: revisá los grupos asignados.';
    }
    if (error.status === 400) return 'Revisá los datos del grupo.';
    if (error.status === 403) return 'No tenés permiso para administrar grupos de opciones.';
    if (error.status === 0) return 'No se pudo conectar con el servidor.';
  }
  return 'No se pudo guardar el grupo de opciones.';
}

const INVALID_OPTION_REASONS: Record<string, string> = {
  option_not_found: 'una opción ya no existe',
  option_not_assigned: 'una opción no pertenece a este producto',
  group_missing: 'falta elegir una opción obligatoria',
  selection_min: 'faltan opciones obligatorias',
  selection_max: 'hay más opciones de las permitidas',
  quantity_range: 'la cantidad de una opción está fuera de rango',
  option_duplicated: 'una opción está repetida',
  line_duplicated: 'la misma configuración está cargada dos veces',
  lines_limit: 'el pedido supera el máximo de líneas',
  // Combos (F6): slots de elección y entradas de hijos fijos.
  slot_item_not_found: 'un componente del combo ya no existe',
  slot_item_not_assigned: 'un componente no pertenece a este combo',
  slot_missing: 'falta elegir un componente obligatorio del combo',
  slot_selection_min: 'faltan componentes obligatorios del combo',
  slot_selection_max: 'hay más componentes de los permitidos',
  slot_item_duplicated: 'un componente del combo está repetido',
  slot_not_found: 'un hijo fijo del combo ya no existe',
  slot_duplicated: 'un hijo fijo del combo está repetido',
};

/** Texto de una razón de `INVALID_OPTIONS` (incluidas las de combos); null si no se conoce. */
export function invalidOptionReasonText(reason: string | undefined): string | null {
  return reason ? INVALID_OPTION_REASONS[reason] ?? null : null;
}

/** Mensaje del 400 `INVALID_OPTIONS`: señala la línea del body cuando el servidor la informa. */
export function invalidOptionsMessage(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code !== 'INVALID_OPTIONS') return null;
  const details = error.details.filter((detail) => detail.reason);
  const first = details[0];
  const reason = invalidOptionReasonText(first?.reason);
  const line = first?.line_index;
  if (reason && line !== undefined) return `Línea ${line + 1}: ${reason}.`;
  if (reason) return `Revisá las opciones: ${reason}.`;
  return 'Revisá las opciones elegidas en la orden.';
}
