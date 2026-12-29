/**
 * Error de la API y su detalle tipado. Vive aparte de `api.ts` (módulo hoja) para que las
 * reglas puras (`combo-rules`, `option-rules`) lo importen sin crear un ciclo con `api`.
 */

/** Detalle de un error con `details`: 409 de pedido y 400 `INVALID_OPTIONS` (F5). */
export type ApiErrorDetail = {
  /** Línea del body (0-based) en `INVALID_OPTIONS` y algunos 409. */
  line_index?: number;
  option_id?: string;
  group_id?: string;
  /** Razón puntual: `option_not_found`, `option_unavailable`, `quantity_range`, etc. */
  reason?: string;
  /** Nombre del producto en los 409 `PRODUCTS_UNAVAILABLE`. */
  name?: string;
  /** Hijo de un combo que bloquea la línea (`child_unavailable`, F6). */
  child_name?: string;
  /** Slot de la estructura (`INVALID_COMBO`, 422): índice 0-based. */
  slot_index?: number;
  /** Slot del combo en un 400 `INVALID_OPTIONS` (F6). */
  slot_id?: string;
  /** Índice 0-based de la entrada de `children[]` en un 400 `INVALID_OPTIONS` (F6). */
  child_index?: number;
  /** Hijo del combo en un 400 `INVALID_OPTIONS` (F6); permite nombrarlo con el catálogo. */
  child_product_id?: string;
  /** Campo de entrega en un 400 `INVALID_DELIVERY` (entrega 2). */
  field?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const optionalString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

const optionalIndex = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;

export function parseErrorDetails(raw: unknown): ApiErrorDetail[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).flatMap((detail): ApiErrorDetail[] => {
    const parsed: ApiErrorDetail = {};
    const lineIndex = optionalIndex(detail.line_index);
    const optionId = optionalString(detail.option_id);
    const groupId = optionalString(detail.group_id);
    const reason = optionalString(detail.reason);
    const name = optionalString(detail.name);
    const childName = optionalString(detail.child_name);
    const slotIndex = optionalIndex(detail.slot_index);
    const slotId = optionalString(detail.slot_id);
    const childIndex = optionalIndex(detail.child_index);
    const childProductId = optionalString(detail.child_product_id);
    const field = optionalString(detail.field);
    if (lineIndex !== undefined) parsed.line_index = lineIndex;
    if (optionId !== undefined) parsed.option_id = optionId;
    if (groupId !== undefined) parsed.group_id = groupId;
    if (reason !== undefined) parsed.reason = reason;
    if (name !== undefined) parsed.name = name;
    if (childName !== undefined) parsed.child_name = childName;
    if (slotIndex !== undefined) parsed.slot_index = slotIndex;
    if (slotId !== undefined) parsed.slot_id = slotId;
    if (childIndex !== undefined) parsed.child_index = childIndex;
    if (childProductId !== undefined) parsed.child_product_id = childProductId;
    if (field !== undefined) parsed.field = field;
    // Sin ningún campo reconocido el detalle no aporta nada al cliente.
    return Object.keys(parsed).length > 0 ? [parsed] : [];
  });
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
    readonly unavailableNames: string[] = [],
    /** `details[].reason` del 409 (p. ej. 'out_of_schedule'), sin repetir. */
    readonly unavailableReasons: string[] = [],
    /** Detalle crudo y tipado de los errores con `details` (F5). */
    readonly details: ApiErrorDetail[] = [],
    /** `details` cuando el servidor lo manda como objeto (p. ej. `STORE_CLOSED.opens_at`). */
    readonly detailsObject: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
