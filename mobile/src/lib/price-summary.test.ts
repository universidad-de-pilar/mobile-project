import { priceSummary } from './price-summary';

const slot = (days: number, start: string, end: string) => ({ days, start, end });
const lunch = slot(31, '12:00', '15:00');

describe('priceSummary', () => {
  it('summarizes amount, date range and slots', () => {
    expect(priceSummary({ amount: '1500', from: '2026-12-01', to: '2026-12-31', slots: [lunch] })).toBe(
      '$1.500 · 1/12–31/12 · Lun a Vie 12:00 a 15:00',
    );
  });

  it('accepts the editor amount with comma decimal', () => {
    expect(priceSummary({ amount: '1.500,50', from: '2026-01-05', to: null, slots: [] })).toBe(
      '$1.500,50 · desde 5/1 · Todo el día',
    );
  });

  it('labels an open start or no dates', () => {
    expect(priceSummary({ amount: '800', from: null, to: '2026-03-09', slots: [] })).toBe('$800 · hasta 9/3 · Todo el día');
    expect(priceSummary({ amount: '800', from: null, to: null, slots: [lunch] })).toBe(
      '$800 · Sin fechas · Lun a Vie 12:00 a 15:00',
    );
  });

  it('shows the first two slots and counts the rest', () => {
    const slots = [lunch, slot(96, '09:00', '13:00'), slot(1, '20:00', '23:59'), slot(2, '20:00', '23:59')];
    expect(priceSummary({ amount: '100', from: null, to: null, slots })).toBe(
      '$100 · Sin fechas · Lun a Vie 12:00 a 15:00, Fin de semana 9:00 a 13:00 +2',
    );
  });

  it('flags an empty or invalid amount and a partial date', () => {
    expect(priceSummary({ amount: ' ', from: '0000-00-00', to: '2026-02-30', slots: [] })).toBe(
      'Sin monto · ?–? · Todo el día',
    );
    expect(priceSummary({ amount: '0', from: null, to: null, slots: [] })).toBe('Monto inválido · Sin fechas · Todo el día');
  });
});
