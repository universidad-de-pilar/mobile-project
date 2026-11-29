import {
  delta,
  deviceTimeZone,
  fillDays,
  fillHours,
  formatDelta,
  formatDuration,
  formatPercent,
  metricsRange,
  scaleBars,
} from './metrics-rules';

describe('deviceTimeZone', () => {
  const original = Intl.DateTimeFormat;

  afterEach(() => {
    Object.defineProperty(Intl, 'DateTimeFormat', { value: original, configurable: true, writable: true });
  });

  it('returns the zone the device reports', () => {
    expect(deviceTimeZone()).toBe(original().resolvedOptions().timeZone);
  });

  it('falls back to UTC when the runtime reports no zone', () => {
    Object.defineProperty(Intl, 'DateTimeFormat', {
      value: () => ({ resolvedOptions: () => ({}) }),
      configurable: true,
      writable: true,
    });
    expect(deviceTimeZone()).toBe('UTC');
  });

  it('falls back to UTC when the runtime throws', () => {
    Object.defineProperty(Intl, 'DateTimeFormat', {
      value: () => {
        throw new Error('sin Intl');
      },
      configurable: true,
      writable: true,
    });
    expect(deviceTimeZone()).toBe('UTC');
  });
});

describe('metricsRange', () => {
  const now = new Date(2026, 10, 29, 15, 30);

  it('today goes from local midnight to the next local midnight', () => {
    expect(metricsRange(now, 'today')).toEqual({
      from: new Date(2026, 10, 29).toISOString(),
      to: new Date(2026, 10, 30).toISOString(),
    });
  });

  it('7d covers the last seven local days, today included', () => {
    expect(metricsRange(now, '7d')).toEqual({
      from: new Date(2026, 10, 23).toISOString(),
      to: new Date(2026, 10, 30).toISOString(),
    });
  });

  it('30d covers the last thirty local days, today included', () => {
    expect(metricsRange(now, '30d')).toEqual({
      from: new Date(2026, 9, 31).toISOString(),
      to: new Date(2026, 10, 30).toISOString(),
    });
  });

  it('rolls over months and years', () => {
    expect(metricsRange(new Date(2027, 0, 2, 9), '30d')).toEqual({
      from: new Date(2026, 11, 4).toISOString(),
      to: new Date(2027, 0, 3).toISOString(),
    });
  });

  it('starts every range at local midnight', () => {
    for (const period of ['today', '7d', '30d'] as const) {
      const start = new Date(metricsRange(now, period).from);
      expect([start.getHours(), start.getMinutes(), start.getSeconds(), start.getMilliseconds()]).toEqual([0, 0, 0, 0]);
    }
  });
});

// Los límites se calculan por días de calendario: restar 24 h por día mueve
// el rango en las zonas con horario de verano y estos casos lo detectan.
describe('metricsRange en días con cambio de hora', () => {
  it('starts the changeover day at local midnight', () => {
    const { from, to } = metricsRange(new Date(2026, 2, 8, 23, 0), 'today');
    const start = new Date(from);
    const end = new Date(to);
    expect([start.getFullYear(), start.getMonth(), start.getDate()]).toEqual([2026, 2, 8]);
    expect([end.getFullYear(), end.getMonth(), end.getDate()]).toEqual([2026, 2, 9]);
    expect([start.getHours(), end.getHours()]).toEqual([0, 0]);
  });

  it('keeps calendar days when a week crosses the changeover', () => {
    const range = metricsRange(new Date(2026, 2, 10, 12, 0), '7d');
    expect(range.from).toBe(new Date(2026, 2, 4).toISOString());
    expect(range.to).toBe(new Date(2026, 2, 11).toISOString());
  });
});

describe('fillDays', () => {
  const tz = 'America/Argentina/Buenos_Aires';

  it('fills the gaps between the days the API returns', () => {
    const rows = [
      { day: '2026-11-27', orders: 4, revenue: '8000.00' },
      { day: '2026-11-29', orders: 2, revenue: '3000.00' },
    ];
    expect(fillDays(rows, '2026-11-27T03:00:00.000Z', '2026-11-30T03:00:00.000Z', tz)).toEqual([
      { day: '2026-11-27', orders: 4, revenue: '8000.00' },
      { day: '2026-11-28', orders: 0, revenue: '0.00' },
      { day: '2026-11-29', orders: 2, revenue: '3000.00' },
    ]);
  });

  it('returns every day with zeros when there are no sales', () => {
    expect(fillDays([], '2026-11-27T03:00:00.000Z', '2026-11-30T03:00:00.000Z', tz).map((r) => r.day)).toEqual([
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
    ]);
  });

  it('crosses a month boundary with calendar arithmetic', () => {
    expect(fillDays([], '2026-10-30T03:00:00.000Z', '2026-11-02T03:00:00.000Z', tz).map((r) => r.day)).toEqual([
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
    ]);
  });

  it('keeps one row per local day when the clock changes', () => {
    expect(
      fillDays([], '2026-10-31T04:00:00.000Z', '2026-11-03T05:00:00.000Z', 'America/New_York').map((r) => r.day),
    ).toEqual(['2026-10-31', '2026-11-01', '2026-11-02']);
  });

  it('includes the last day when `to` is not local midnight', () => {
    expect(fillDays([], '2026-11-27T03:00:00.000Z', '2026-11-30T18:00:00.000Z', tz).map((r) => r.day)).toEqual([
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
    ]);
  });

  it('returns a single day when `from` and `to` share the local day', () => {
    const rows = [{ day: '2026-11-30', orders: 2, revenue: '500.00' }];
    expect(fillDays(rows, '2026-11-30T13:00:00.000Z', '2026-11-30T18:00:00.000Z', tz)).toEqual(rows);
  });

  it('keeps the same days when `to` is local midnight', () => {
    expect(fillDays([], '2026-11-27T03:00:00.000Z', '2026-11-30T03:00:00.000Z', tz).map((r) => r.day)).toEqual([
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
    ]);
  });

  it('uses the device zone by default', () => {
    const range = metricsRange(new Date(2026, 10, 29, 15, 0), '7d');
    expect(fillDays([], range.from, range.to).map((r) => r.day)).toEqual([
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
    ]);
  });

  it('returns an empty list for an empty range', () => {
    expect(fillDays([], '2026-11-29T03:00:00.000Z', '2026-11-29T03:00:00.000Z', tz)).toEqual([]);
  });
});

describe('fillHours', () => {
  it('fills the 24 hours with zeros and keeps the rows with data', () => {
    const rows = fillHours([
      { hour: 3, orders: 2, revenue: '1500.00' },
      { hour: 23, orders: 1, revenue: '300.00' },
    ]);
    expect(rows).toHaveLength(24);
    expect(rows.map((r) => r.hour)).toEqual(Array.from({ length: 24 }, (_, i) => i));
    expect(rows[0]).toEqual({ hour: 0, orders: 0, revenue: '0.00' });
    expect(rows[3]).toEqual({ hour: 3, orders: 2, revenue: '1500.00' });
    expect(rows[23].orders).toBe(1);
  });

  it('returns 24 empty hours when the period has no sales', () => {
    const rows = fillHours([]);
    expect(rows).toHaveLength(24);
    expect(rows.every((r) => r.orders === 0 && r.revenue === '0.00')).toBe(true);
  });
});

describe('scaleBars', () => {
  it('scales to the tallest value', () => {
    expect(scaleBars([0, 5, 10])).toEqual([0, 0.5, 1]);
  });

  it('returns zeros when every value is zero', () => {
    expect(scaleBars([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it('handles an empty series', () => {
    expect(scaleBars([])).toEqual([]);
  });
});

describe('formatPercent', () => {
  it('formats a ratio with one decimal and a comma', () => {
    expect(formatPercent('0.0667')).toBe('6,7 %');
    expect(formatPercent('1')).toBe('100,0 %');
    expect(formatPercent('0')).toBe('0,0 %');
  });

  it('shows a dash when there is nothing to compute', () => {
    expect(formatPercent(null)).toBe('—');
  });
});

describe('formatDuration', () => {
  it('shows a dash when the average is null', () => {
    expect(formatDuration(null)).toBe('—');
  });

  it('formats minutes and hours in Spanish', () => {
    expect(formatDuration(1200)).toBe('20 min');
    expect(formatDuration(4800)).toBe('1 h 20 min');
    expect(formatDuration(3600)).toBe('1 h');
  });

  it('marks an average under a minute', () => {
    expect(formatDuration(30)).toBe('< 1 min');
  });
});

describe('delta', () => {
  it('returns the signed relative change', () => {
    expect(delta(120, 100)).toBeCloseTo(0.2, 5);
    expect(delta(100, 120)).toBeCloseTo(-0.1667, 4);
    expect(delta('133.00', '100.00')).toBeCloseTo(0.33, 5);
    expect(delta(0, 100)).toBe(-1);
  });

  it('is null when there is no previous value to compare', () => {
    expect(delta(100, 0)).toBeNull();
    expect(delta(100, '0.00')).toBeNull();
    expect(delta(100, null)).toBeNull();
    expect(delta(null, 100)).toBeNull();
    expect(delta(100, 'abc')).toBeNull();
  });
});

describe('formatDelta', () => {
  it('adds the sign and the decimal comma', () => {
    expect(formatDelta(0.2)).toBe('+20,0 %');
    expect(formatDelta(-0.05)).toBe('-5,0 %');
    expect(formatDelta(0)).toBe('0,0 %');
  });

  it('shows a dash when there is no comparison', () => {
    expect(formatDelta(null)).toBe('—');
  });
});
