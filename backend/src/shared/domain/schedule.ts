import { invalidSlot, slotOverlap } from "./schedule.errors";

// Franja de disponibilidad: days es mascara de bits (lunes=1 ... domingo=64); start/end "HH:MM", [start,end).
export interface AvailabilitySlot { days: number; start: string; end: string }

// 00:00..23:59. La agenda de pantallas no cruza medianoche, por eso su inicio y fin usan este formato.
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
// La disponibilidad admite 24:00 solo como fin (ultimo minuto del dia); Postgres TIME lo acepta.
export const END_TIME_RE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

export const MAX_SLOTS_PER_OWNER = 50;

// Regla de pantallas: days 1..127 y fin posterior al inicio por comparacion de texto. Sin tocar su comportamiento.
export const isValidSlot = (slot: Pick<AvailabilitySlot, 'days' | 'start' | 'end'>) =>
    slot.days >= 1 && slot.days <= 127 && slot.start < slot.end;

// Regla de disponibilidad: ademas exige formato HH:MM y admite 24:00 como fin.
export const isValidAvailabilitySlot = (slot: AvailabilitySlot) =>
    slot.days >= 1 && slot.days <= 127 && TIME_RE.test(slot.start) && END_TIME_RE.test(slot.end) && slot.start < slot.end;

// "HH:MM" compara correctamente como texto. Intervalos [start, end): franjas contiguas no solapan.
export const slotsOverlap = (a: Pick<AvailabilitySlot, 'days' | 'start' | 'end'>, b: Pick<AvailabilitySlot, 'days' | 'start' | 'end'>) =>
    (a.days & b.days) !== 0 && a.start < b.end && b.start < a.end;

// Primer par de indices que se solapa, o null.
export const findOverlap = (slots: AvailabilitySlot[]): [number, number] | null => {
    for (let i = 0; i < slots.length; i++)
        for (let j = i + 1; j < slots.length; j++)
            if (slotsOverlap(slots[i], slots[j])) return [i, j];
    return null;
};

// Valida forma y solape; el tope de 50 lo aplica el DTO con @ArrayMaxSize (400), igual que pantallas.
export const validateSlots = (slots: AvailabilitySlot[]): void => {
    if (!slots.every(isValidAvailabilitySlot)) throw invalidSlot();
    const overlap = findOverlap(slots);
    if (overlap) throw slotOverlap(overlap);
};

// Orden determinista del contrato: por dias, luego inicio, luego fin.
export const compareSlots = (a: AvailabilitySlot, b: AvailabilitySlot) =>
    a.days - b.days || a.start.localeCompare(b.start) || a.end.localeCompare(b.end);

const WEEKDAY_TO_BIT: Record<string, number> = { Mon: 1, Tue: 2, Wed: 4, Thu: 8, Fri: 16, Sat: 32, Sun: 64 };

// Dia de la semana y "HH:MM" del instante `now` en la zona del local, con Intl nativo (sin librerias).
export const toLocalParts = (now: Date, timeZone: string): { dayBit: number; time: string } => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return { dayBit: WEEKDAY_TO_BIT[get('weekday')] ?? 0, time: `${get('hour')}:${get('minute')}` };
};

// Fecha calendario local "YYYY-MM-DD" del instante en la zona del local, con Intl nativo.
export const toLocalDate = (now: Date, timeZone: string): string => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
};

// Sin franjas = siempre dentro.
export const isWithinSlots = (slots: AvailabilitySlot[], dayBit: number, time: string) =>
    slots.length === 0 || slots.some((s) => (s.days & dayBit) !== 0 && s.start <= time && time < s.end);

const WEEKDAY_BIT_BY_GETDAY = [64, 1, 2, 4, 8, 16, 32];

// Minutos de reloj de pared local (fecha y hora como si fueran UTC) de un instante UTC.
const localWallMinutes = (instantMs: number, timeZone: string): number => {
    const date = new Date(instantMs);
    const [year, month, day] = toLocalDate(date, timeZone).split('-').map(Number);
    const [hour, minute] = toLocalParts(date, timeZone).time.split(':').map(Number);
    return Date.UTC(year, month - 1, day, hour, minute) / 60000;
};

const offsetMinutesAt = (instantMs: number, timeZone: string): number =>
    localWallMinutes(instantMs, timeZone) - Math.floor(instantMs / 60000);

// Instantes UTC (ms) de una hora local de reloj; en el retroceso de DST puede haber dos.
// Si la hora cae en el hueco de primavera, devuelve el instante en que el reloj la alcanza.
const wallTimeInstants = (year: number, month: number, day: number, time: string, timeZone: string): number[] => {
    const [hour, minute] = time.split(':').map(Number);
    const target = Date.UTC(year, month - 1, day, hour, minute) / 60000;
    const offsets = [...new Set([
        offsetMinutesAt((target - 24 * 60) * 60000, timeZone),
        offsetMinutesAt((target + 24 * 60) * 60000, timeZone),
    ])];
    const candidates = offsets.map((offset) => target - offset);
    const exact = candidates.filter((candidate) => localWallMinutes(candidate * 60000, timeZone) === target);
    if (exact.length > 0) {
        return [...new Set(exact)].sort((a, b) => a - b).map((candidate) => candidate * 60000);
    }
    // Hueco de DST: el reloj salta por encima de la hora local pedida.
    let lo = Math.min(...candidates);
    let hi = Math.max(...candidates);
    if (localWallMinutes(lo * 60000, timeZone) >= target) return [lo * 60000];
    if (localWallMinutes(hi * 60000, timeZone) < target) return [];
    while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (localWallMinutes(mid * 60000, timeZone) >= target) hi = mid;
        else lo = mid + 1;
    }
    return [lo * 60000];
};

// Proximo inicio de franja desde `now` (inclusive), en la zona del local. null si no hay
// franjas o si ninguna abre en los proximos 14 dias (dos semanas: una franja semanal puede
// saltearse por DST y la proxima aparicion queda hasta 13 dias despues de hoy).
export const nextOpeningAt = (slots: AvailabilitySlot[], now: Date, timeZone: string): Date | null => {
    if (slots.length === 0) return null;
    const [year, month, day] = toLocalDate(now, timeZone).split('-').map(Number);
    const nowMs = now.getTime();
    for (let dayOffset = 0; dayOffset <= 14; dayOffset++) {
        const calendar = new Date(Date.UTC(year, month - 1, day + dayOffset));
        const dayBit = WEEKDAY_BIT_BY_GETDAY[calendar.getUTCDay()];
        let best: number | null = null;
        for (const slot of slots) {
            if ((slot.days & dayBit) === 0) continue;
            for (const instant of wallTimeInstants(
                calendar.getUTCFullYear(), calendar.getUTCMonth() + 1, calendar.getUTCDate(), slot.start, timeZone,
            )) {
                if (instant < nowMs || (best !== null && instant >= best)) continue;
                const local = toLocalParts(new Date(instant), timeZone);
                if (!isWithinSlots([slot], local.dayBit, local.time)) continue;
                best = instant;
            }
        }
        if (best !== null) return new Date(best);
    }
    return null;
};
