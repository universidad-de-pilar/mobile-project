/** Zona IANA del dispositivo; el backend agrupa los días con ella. */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export type MetricsPeriod = 'today' | '7d' | '30d';

const PERIOD_DAYS: Record<MetricsPeriod, number> = { today: 1, '7d': 7, '30d': 30 };

// Fecha local de `base` corrida días enteros: Date(y, m, d + n) respeta el
// calendario y los cambios de horario, a diferencia de sumar 24 h.
const dayStart = (base: Date, offsetDays: number) =>
  new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);

/** Rango local del período: `from` inclusivo y `to` exclusivo, como los espera la API. */
export function metricsRange(now: Date, period: MetricsPeriod): { from: string; to: string } {
  return {
    from: dayStart(now, 1 - PERIOD_DAYS[period]).toISOString(),
    to: dayStart(now, 1).toISOString(),
  };
}

export type DayRow = { day: string; orders: number; revenue: string };

const CIVIL_DAY_MS = 86_400_000;

const localCivilDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

// Día de calendario, en ms UTC, que `date` representa en `tz`.
function civilDay(date: Date, tz: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    return Date.UTC(part('year'), part('month') - 1, part('day'));
  } catch {
    return localCivilDay(date);
  }
}

const civilKey = (day: number) => {
  const date = new Date(day);
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dayOfMonth = String(date.getUTCDate()).padStart(2, '0');
  return `${date.getUTCFullYear()}-${month}-${dayOfMonth}`;
};

/**
 * Un punto por día local del rango [from, to). La API solo devuelve los días
 * con ventas; acá se completan con cero y se respeta el calendario (DST).
 */
export function fillDays(rows: DayRow[], from: string, to: string, tz: string = deviceTimeZone()): DayRow[] {
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];
  const first = civilDay(start, tz);
  // `to` es exclusivo: el último día es el que contiene el instante anterior.
  const last = civilDay(new Date(end.getTime() - 1), tz);
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const days: DayRow[] = [];
  for (let cursor = first; cursor <= last; cursor += CIVIL_DAY_MS) {
    const day = civilKey(cursor);
    days.push(byDay.get(day) ?? { day, orders: 0, revenue: '0.00' });
  }
  return days;
}

export type HourRow = { hour: number; orders: number; revenue: string };

/** Completa las 24 horas: la API solo devuelve las que tuvieron ventas. */
export function fillHours(rows: HourRow[]): HourRow[] {
  const hours = Array.from({ length: 24 }, (_, hour): HourRow => ({ hour, orders: 0, revenue: '0.00' }));
  for (const row of rows) if (row.hour >= 0 && row.hour < 24) hours[row.hour] = row;
  return hours;
}

/** Alturas relativas 0..1 para dibujar barras; todo en cero queda plano. */
export function scaleBars(values: number[]): number[] {
  const max = Math.max(0, ...values);
  return values.map((value) => (max > 0 && value > 0 ? value / max : 0));
}

const percentText = (fraction: number) => `${(fraction * 100).toFixed(1).replace('.', ',')} %`;

/** `"0.0667"` se muestra como `"6,7 %"`. */
export function formatPercent(ratio: string | null): string {
  if (ratio === null) return '—';
  const value = Number(ratio);
  return Number.isFinite(value) ? percentText(value) : '—';
}

/** Promedio de entrega en texto corto: `"—"`, `"20 min"` o `"1 h 20 min"`. */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 60) return '< 1 min';
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${totalMinutes} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

type MetricValue = number | string | null | undefined;

const metricNumber = (value: MetricValue): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
};

/** Variación relativa contra el período anterior; null si no hay base (0 o null). */
export function delta(current: MetricValue, previous: MetricValue): number | null {
  const from = metricNumber(current);
  const base = metricNumber(previous);
  if (from === null || base === null || base === 0) return null;
  return (from - base) / base;
}

/** `0.2` se muestra como `"+20,0 %"`. */
export function formatDelta(relative: number | null): string {
  if (relative === null || !Number.isFinite(relative)) return '—';
  const percentage = Math.round(relative * 1000) / 10;
  if (percentage === 0) return '0,0 %';
  return `${percentage > 0 ? '+' : '-'}${Math.abs(percentage).toFixed(1).replace('.', ',')} %`;
}
