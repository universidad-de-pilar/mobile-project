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
