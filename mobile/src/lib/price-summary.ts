import type { AvailabilitySlot } from '@/lib/availability-rules';
import { formatPrice } from '@/lib/format-price';
import { parsePrice } from '@/lib/money-rules';
import { isValidCalendarDate } from '@/lib/price-rules';
import { daysLabel, formatTime } from '@/lib/schedule-rules';

/** Precio condicionado tal como lo edita el formulario: monto como texto (coma decimal). */
export type PriceDraft = { amount: string; from: string | null; to: string | null; slots: AvailabilitySlot[] };

const SLOTS_SHOWN = 2;

// Una fecha parcial o inválida del editor se muestra como "?" hasta que se corrija.
const dayMonth = (date: string) => {
  if (!isValidCalendarDate(date)) return '?';
  const [, month, day] = date.split('-');
  return `${Number(day)}/${Number(month)}`;
};

function amountLabel(amount: string): string {
  if (!amount.trim()) return 'Sin monto';
  const value = parsePrice(amount);
  return value ? formatPrice(value) : 'Monto inválido';
}

function datesLabel(from: string | null, to: string | null): string {
  if (from !== null && to !== null) return `${dayMonth(from)}–${dayMonth(to)}`;
  if (from !== null) return `desde ${dayMonth(from)}`;
  if (to !== null) return `hasta ${dayMonth(to)}`;
  return 'Sin fechas';
}

// Mismo texto que `slotLabel` pero sin su " · " interno, que choca con el separador del resumen.
function slotsLabel(slots: AvailabilitySlot[]): string {
  if (slots.length === 0) return 'Todo el día';
  const shown = slots
    .slice(0, SLOTS_SHOWN)
    .map((s) => `${daysLabel(s.days)} ${formatTime(s.start)} a ${formatTime(s.end)}`)
    .join(', ');
  const rest = slots.length - SLOTS_SHOWN;
  return rest > 0 ? `${shown} +${rest}` : shown;
}

/** Resumen en una línea: `"$1.500 · 1/12–31/12 · Lun a Vie 12:00 a 15:00 +2"`. */
export function priceSummary(p: PriceDraft): string {
  return [amountLabel(p.amount), datesLabel(p.from, p.to), slotsLabel(p.slots)].join(' · ');
}
