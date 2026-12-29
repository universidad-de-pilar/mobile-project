import {
  findOverlap,
  isValidAvailabilitySlot,
  isWithinSlots,
  slotsOverlap,
  type AvailabilitySlot,
} from '@/lib/availability-rules';
import { formatPrice } from '@/lib/format-price';

/**
 * Espejo puro de los precios condicionados del backend:
 * `backend/src/shared/domain/pricing.ts` (y `toLocalDate` de `schedule.ts`, que vive en
 * `availability-rules.ts`). El test espejo `price-rules.test.ts` y
 * `backend/test/shared/pricing.spec.ts` detectan cualquier divergencia.
 *
 * Única diferencia deliberada: `validatePrices` devuelve un resultado en lugar de lanzar,
 * para que el editor muestre el aviso local y bloquee el guardado.
 */

// Idéntica a la del monto del producto (`product.dto.ts`).
export const PRICE_RE = /^[0-9]{1,7}(\.[0-9]{1,2})?$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_PRICES_PER_PRODUCT = 20;
export const MAX_PRICE_SLOTS = 10;

// Precio condicionado: fechas inclusivas [from, to] (null = abierto) y franjas ([] = todo el día).
export type ConditionalPrice = {
  amount: string;
  from: string | null;
  to: string | null;
  slots: AvailabilitySlot[];
};

// Validez de calendario real (rechaza 2026-02-30); espejo de la regla del DTO/backend.
/**
 * Valor interno para una fecha nativa a medio completar: el editor lo trata como
 * fecha inválida (bloquea Guardar) y nunca se envía al backend.
 */
export const PARTIAL_DATE = '0000-00-00';

export const isValidCalendarDate = (value: string): boolean => {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

// maxStart: null = -infinito; minEnd: null = +infinito. YYYY-MM-DD compara correctamente como texto.
const maxStart = (a: string | null, b: string | null) => (a === null ? b : b === null ? a : a > b ? a : b);
const minEnd = (a: string | null, b: string | null) => (a === null ? b : b === null ? a : a < b ? a : b);

// Dos rangos de fechas inclusivos se intersecan si [maxStart, minEnd] no es vacío.
export const dateRangesOverlap = (
  a: Pick<ConditionalPrice, 'from' | 'to'>,
  b: Pick<ConditionalPrice, 'from' | 'to'>,
): boolean => {
  const lo = maxStart(a.from, b.from);
  const hi = minEnd(a.to, b.to);
  if (lo === null || hi === null) return true; // un lado abierto por ambos extremos: siempre se cruzan
  return lo <= hi;
};

// Sin franjas = todo el día (cruza con cualquier franja); con franjas, cualquier par solapado.
export const timeWindowsOverlap = (a: AvailabilitySlot[], b: AvailabilitySlot[]): boolean =>
  a.length === 0 || b.length === 0 || a.some((x) => b.some((y) => slotsOverlap(x, y)));

export const pricesOverlap = (a: ConditionalPrice, b: ConditionalPrice): boolean =>
  dateRangesOverlap(a, b) && timeWindowsOverlap(a.slots, b.slots);

// Primer par de índices de precios que se solapa, o null.
export const findPriceOverlap = (prices: ConditionalPrice[]): [number, number] | null => {
  for (let i = 0; i < prices.length; i++)
    for (let j = i + 1; j < prices.length; j++) if (pricesOverlap(prices[i], prices[j])) return [i, j];
  return null;
};

/**
 * Aviso local del editor; `null` cuando el conjunto es válido.
 * `code` distingue la forma inválida de la franja del solape entre franjas.
 */
export type PriceIssue = {
  type: 'invalid_price' | 'price_overlap' | 'slot';
  index?: number;
  pair?: [number, number];
  code?: 'invalid_slot' | 'slot_overlap';
};

const slotsIssue = (slots: AvailabilitySlot[]): 'invalid_slot' | 'slot_overlap' | null => {
  if (!slots.every(isValidAvailabilitySlot)) return 'invalid_slot';
  return findOverlap(slots) ? 'slot_overlap' : null;
};

// Regla del conjunto (mismo orden que el backend): fechas o franjas por precio, from <= to,
// franjas válidas de F2 y sin solape entre precios.
export function validatePrices(prices: ConditionalPrice[]): PriceIssue | null {
  for (let i = 0; i < prices.length; i++) {
    const p = prices[i];
    if (p.from !== null && p.to !== null && p.from > p.to) return { type: 'invalid_price', index: i };
    if (p.from === null && p.to === null && p.slots.length === 0) return { type: 'invalid_price', index: i };
    const code = slotsIssue(p.slots);
    if (code) return { type: 'slot', index: i, code };
  }
  const overlap = findPriceOverlap(prices);
  return overlap ? { type: 'price_overlap', pair: overlap } : null;
}

// Aplica si la fecha local cae en [from, to] y la franja cubre el día/hora. [] = todo el día.
export const priceApplies = (p: ConditionalPrice, date: string, dayBit: number, time: string): boolean => {
  if (p.from !== null && date < p.from) return false;
  if (p.to !== null && date > p.to) return false;
  return p.slots.length === 0 || isWithinSlots(p.slots, dayBit, time);
};

// Vigente: el condicionado que aplica (los válidos no se solapan, así que a lo sumo uno), o null.
export const selectActivePrice = (
  prices: ConditionalPrice[],
  date: string,
  dayBit: number,
  time: string,
): ConditionalPrice | null => prices.find((p) => priceApplies(p, date, dayBit, time)) ?? null;

// Monto a cobrar/mostrar: el condicionado que aplica o el base.
export const effectivePriceAmount = (
  basePrice: string,
  prices: ConditionalPrice[],
  date: string,
  dayBit: number,
  time: string,
): string => selectActivePrice(prices, date, dayBit, time)?.amount ?? basePrice;

// Orden canónico del contrato: from asc (null primero), to asc (null último), monto asc, franjas.
const slotKey = (slots: AvailabilitySlot[]) => slots.map((s) => `${s.days}:${s.start}:${s.end}`).join('|');
// '9999-12-31' representa "sin fin" para que el null quede último en orden ascendente.
export const comparePrices = (a: ConditionalPrice, b: ConditionalPrice) =>
  (a.from ?? '').localeCompare(b.from ?? '') ||
  (a.to ?? '9999-12-31').localeCompare(b.to ?? '9999-12-31') ||
  Number(a.amount) - Number(b.amount) ||
  slotKey(a.slots).localeCompare(slotKey(b.slots));

/** Copia ordenada, sin mutar la lista del editor. */
export const sortPrices = (prices: ConditionalPrice[]) => [...prices].sort(comparePrices);

// Badge "Vencido": la fecha de fin quedó antes de hoy en la zona del local.
export const isExpiredPrice = (p: ConditionalPrice, todayLocalDate: string): boolean =>
  p.to !== null && p.to < todayLocalDate;

// Montos decimales en centavos: "9.90" es menor que "10.00" (como texto no lo sería).
export function parsePriceCents(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

/** -1 si a < b, 0 si son iguales, 1 si a > b; null si algún monto no es válido. */
export function comparePriceAmounts(a: string, b: string): number | null {
  const left = parsePriceCents(a);
  const right = parsePriceCents(b);
  if (left === null || right === null) return null;
  return left === right ? 0 : left < right ? -1 : 1;
}

/** Precio base para tachar: solo si se pidió y el vigente es estrictamente menor. */
export function previousPriceAmount(
  basePrice: string,
  effectivePrice: string,
  showPreviousPrice: boolean,
): string | null {
  if (!showPreviousPrice) return null;
  const comparison = comparePriceAmounts(effectivePrice, basePrice);
  return comparison !== null && comparison < 0 ? basePrice : null;
}

export type PriceDisplay = {
  /** Precio vigente ya formateado, con "Desde" si corresponde. */
  current: string;
  /** Precio base tachado, con "Desde" si corresponde; null si no se muestra. */
  previous: string | null;
  /** Etiqueta accesible "Antes $X, ahora $Y"; null si no hay precio anterior. */
  accessibilityLabel: string | null;
};

/** Decisión de precio vigente y anterior compartida por la tarjeta y la ficha. */
export function priceDisplay(opts: {
  basePrice: string;
  effectivePrice: string;
  showPreviousPrice: boolean;
  from?: boolean;
}): PriceDisplay {
  const from = opts.from ?? false;
  const currentAmount = formatPrice(opts.effectivePrice);
  const previousAmount = previousPriceAmount(opts.basePrice, opts.effectivePrice, opts.showPreviousPrice);
  const previous = previousAmount === null ? null : formatPrice(previousAmount);
  if (previous === null) {
    return { current: from ? `Desde ${currentAmount}` : currentAmount, previous: null, accessibilityLabel: null };
  }
  if (from) {
    return {
      current: `Desde ${currentAmount}`,
      previous: `Desde ${previous}`,
      accessibilityLabel: `Antes desde ${previous}, ahora desde ${currentAmount}`,
    };
  }
  return {
    current: currentAmount,
    previous,
    accessibilityLabel: `Antes ${previous}, ahora ${currentAmount}`,
  };
}
