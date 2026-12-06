import { daysLabel, formatTime, startOptions } from '@/lib/schedule-rules';

/**
 * Espejo puro de la disponibilidad del backend:
 * `backend/src/shared/domain/schedule.ts` y `availability.ts`.
 * El test espejo `availability-rules.test.ts` y `backend/test/shared/*.spec.ts`
 * detectan cualquier divergencia.
 */

// Franja de disponibilidad: `days` es máscara de bits (lunes=1 ... domingo=64); start/end "HH:MM", [start,end).
export type AvailabilitySlot = { days: number; start: string; end: string };

// 00:00..23:59. La agenda de pantallas no cruza medianoche, por eso su inicio y fin usan este formato.
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
// La disponibilidad admite 24:00 solo como fin (último minuto del día).
export const END_TIME_RE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

export const MAX_SLOTS_PER_OWNER = 50;

// Regla de disponibilidad: days 1..127, "HH:MM" y fin posterior al inicio por comparación de texto.
export const isValidAvailabilitySlot = (slot: AvailabilitySlot) =>
  slot.days >= 1 && slot.days <= 127 && TIME_RE.test(slot.start) && END_TIME_RE.test(slot.end) && slot.start < slot.end;

// "HH:MM" compara correctamente como texto. Intervalos [start, end): franjas contiguas no solapan.
export const slotsOverlap = (a: AvailabilitySlot, b: AvailabilitySlot) =>
  (a.days & b.days) !== 0 && a.start < b.end && b.start < a.end;

// Primer par de índices que se solapa, o null.
export function findOverlap(slots: AvailabilitySlot[]): [number, number] | null {
  for (let i = 0; i < slots.length; i++)
    for (let j = i + 1; j < slots.length; j++) if (slotsOverlap(slots[i], slots[j])) return [i, j];
  return null;
}

// Orden determinista del contrato: por días, luego inicio, luego fin.
export const compareSlots = (a: AvailabilitySlot, b: AvailabilitySlot) =>
  a.days - b.days || a.start.localeCompare(b.start) || a.end.localeCompare(b.end);

/** Copia ordenada, sin mutar la lista del editor. */
export const sortSlots = (slots: AvailabilitySlot[]) => [...slots].sort(compareSlots);

export type LocalParts = { dayBit: number; time: string };

const WEEKDAY_TO_BIT: Record<string, number> = { Mon: 1, Tue: 2, Wed: 4, Thu: 8, Fri: 16, Sat: 32, Sun: 64 };

// Día de la semana y "HH:MM" del instante en la zona del local, con Intl nativo (sin librerías).
export const toLocalParts = (now: Date, timeZone: string): LocalParts => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { dayBit: WEEKDAY_TO_BIT[get('weekday')] ?? 0, time: `${get('hour')}:${get('minute')}` };
};

// Fecha calendario local "YYYY-MM-DD" del instante en la zona del local (espejo de `schedule.ts`).
export const toLocalDate = (now: Date, timeZone: string): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

// Sin franjas = siempre dentro.
export const isWithinSlots = (slots: AvailabilitySlot[], dayBit: number, time: string) =>
  slots.length === 0 || slots.some((s) => (s.days & dayBit) !== 0 && s.start <= time && time < s.end);

export type AvailabilityInput = {
  is_available: boolean;
  categorySlots: AvailabilitySlot[]; // [] = sin restricción
  productSlots: AvailabilitySlot[]; // [] = sin restricción
};

// Intersección: is_available manda; categoría y producto restringen con sus franjas (sin franjas = siempre).
export const isAvailableAtLocalParts = (input: AvailabilityInput, { dayBit, time }: LocalParts): boolean => {
  if (!input.is_available) return false;
  return isWithinSlots(input.categorySlots, dayBit, time) && isWithinSlots(input.productSlots, dayBit, time);
};

export const isAvailableNow = (input: AvailabilityInput, now: Date, timeZone: string): boolean =>
  isAvailableAtLocalParts(input, toLocalParts(now, timeZone));

/** `true` si alguna franja de cada lista comparte día y se cruza; listas vacías nunca intersectan. */
export const slotsIntersect = (a: AvailabilitySlot[], b: AvailabilitySlot[]) =>
  a.some((x) => b.some((y) => slotsOverlap(x, y)));

/**
 * Texto corto del horario; null sin franjas (sin restricción). `formatTime` conserva
 * "24:00" tal cual, que se lee como el final del día.
 */
export function availabilityText(slots: AvailabilitySlot[]): string | null {
  if (slots.length === 0) return null;
  const [first] = sortSlots(slots);
  const days = first.days === 127 ? null : daysLabel(first.days);
  const hours = `${formatTime(first.start)} a ${formatTime(first.end)}`;
  const base = days ? `Disponible de ${days}, ${hours}` : `Disponible de ${hours}`;
  const extra = slots.length - 1;
  if (extra === 0) return base;
  return `${base} (y ${extra} ${extra === 1 ? 'horario más' : 'horarios más'})`;
}

/**
 * Intersección de dos listas de franjas: días = AND de máscaras, start = máximo,
 * end = mínimo; las combinaciones vacías se descartan. Sin franjas en una lista,
 * la otra manda (sin restricción).
 */
export function effectiveSlots(
  categorySlots: AvailabilitySlot[],
  productSlots: AvailabilitySlot[],
): AvailabilitySlot[] {
  if (categorySlots.length === 0) return sortSlots(productSlots);
  if (productSlots.length === 0) return sortSlots(categorySlots);
  const result: AvailabilitySlot[] = [];
  for (const category of categorySlots) {
    for (const product of productSlots) {
      const days = category.days & product.days;
      if (days === 0) continue;
      const start = category.start > product.start ? category.start : product.start;
      const end = category.end < product.end ? category.end : product.end;
      if (start < end) result.push({ days, start, end });
    }
  }
  return sortSlots(result);
}

/**
 * Texto de la ventana efectiva (producto ∩ categoría). Sin franjas en ninguna
 * lista devuelve null (siempre disponible). Con ambas listas pero sin
 * intersección, un texto explícito: no hay ningún horario en el que se venda.
 */
export function effectiveAvailabilityText(
  categorySlots: AvailabilitySlot[],
  productSlots: AvailabilitySlot[],
): string | null {
  const effective = effectiveSlots(categorySlots, productSlots);
  if (effective.length > 0) return availabilityText(effective);
  return categorySlots.length === 0 && productSlots.length === 0 ? null : 'No disponible por ahora';
}

/** Mensaje del tope de franjas del SlotSheet; null cuando la selección entra. */
export function slotLimitMessage({
  crossesMidnight,
  remaining,
}: {
  crossesMidnight: boolean;
  remaining?: number;
}): string | null {
  if (remaining === undefined) return null;
  const needed = crossesMidnight ? 2 : 1;
  if (remaining >= needed) return null;
  // El par nocturno no entra pero una franja simple sí: el motivo es el par.
  if (crossesMidnight && remaining >= 1) {
    return 'Este horario no entra: ocupa dos franjas y supera el máximo de horarios.';
  }
  return 'No podés agregar más horarios: llegaste al máximo.';
}

// La madrugada cae en el día siguiente: domingo (64) pasa a lunes (1).
const rotateDays = (days: number) => ((days << 1) & 127) | (days & 64 ? 1 : 0);

/**
 * Par de franjas para un horario que cruza medianoche (20:00-02:00):
 * el tramo de la noche termina en 24:00 y la madrugada arranca en el día rotado.
 */
export function nightSlots(days: number, start: string, end: string): AvailabilitySlot[] {
  return [
    { days, start, end: '24:00' },
    { days: rotateDays(days), start: '00:00', end },
  ];
}

/**
 * Fines válidos cuando la franja termina al día siguiente: pasos de 30 minutos
 * posteriores a 00:00 y anteriores al inicio (el inicio es el mismo string "HH:MM").
 */
export const nightEndOptions = (start: string): string[] =>
  startOptions.filter((t) => t > '00:00' && t < start);

/** Franjas a guardar: una sola, o el par nocturno cuando la franja cruza medianoche. */
export function slotsFromSelection({
  days,
  start,
  end,
  crossesMidnight = false,
}: {
  days: number;
  start: string;
  end: string;
  crossesMidnight?: boolean;
}): AvailabilitySlot[] {
  // Un par nocturno solo es válido con 00:00 < end < start; si no, se devuelve la
  // franja simple (no se inventa madrugada en un día que no corresponde).
  if (crossesMidnight && end > '00:00' && end < start) return nightSlots(days, start, end);
  return [{ days, start, end }];
}
