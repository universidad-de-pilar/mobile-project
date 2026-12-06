import {
  comparePrices, dateRangesOverlap, effectivePriceAmount, findPriceOverlap, groupPricesByProduct, isValidCalendarDate, priceApplies, pricesOverlap,
  selectActivePrice, timeWindowsOverlap, validatePrices, type ConditionalPrice,
} from 'src/shared/domain/pricing';
import { toLocalDate, toLocalParts } from 'src/shared/domain/schedule';

const BA = 'America/Argentina/Buenos_Aires';
const NY = 'America/New_York';
const MON = 1, TUE = 2, SUN = 64;

const price = (extra: Partial<ConditionalPrice> = {}): ConditionalPrice => ({
  amount: '100.00', from: null, to: null, slots: [], ...extra,
});

const expectCode = (run: () => void, code: string) => {
  const error: any = (() => { try { run(); } catch (e) { return e; } })();
  expect(error).toBeDefined();
  expect(error.getResponse()).toMatchObject({ code });
  return error.getResponse();
};

describe('shared pricing rules', () => {
  describe('toLocalDate', () => {
    it('debe devolver la fecha local de la zona y no la del servidor', () => {
      // 02:00Z del martes 8 son las 23:00 del lunes 7 en Buenos Aires.
      expect(toLocalDate(new Date('2026-12-08T02:00:00Z'), BA)).toBe('2026-12-07');
      expect(toLocalDate(new Date('2026-12-08T03:00:00Z'), BA)).toBe('2026-12-08');
    });

    it('debe aplicar DST: la misma hora UTC cae en otra fecha local', () => {
      // En Nueva York, 04:30Z del 8 de marzo son las 23:30 del 7 (EST -5).
      expect(toLocalDate(new Date('2026-03-08T04:30:00Z'), NY)).toBe('2026-03-07');
      expect(toLocalDate(new Date('2026-03-08T07:30:00Z'), NY)).toBe('2026-03-08');
    });

    it('debe coincidir con toLocalParts en el dia local', () => {
      const now = new Date('2026-12-07T15:00:00Z');
      expect(toLocalDate(now, BA)).toBe('2026-12-07');
      expect(toLocalParts(now, BA)).toEqual({ dayBit: MON, time: '12:00' });
    });
  });

  describe('isValidCalendarDate', () => {
    it.each([
      ['2026-02-28', true],
      ['2024-02-29', true],
      ['2026-02-29', false],
      ['2026-02-30', false],
      ['2026-13-01', false],
      ['2026-00-10', false],
      ['2026-2-3', false],
      ['', false],
    ])('%s -> %s', (value, expected) => {
      expect(isValidCalendarDate(value)).toBe(expected);
    });
  });

  describe('dateRangesOverlap', () => {
    it('dos abiertos por ambos extremos siempre se cruzan', () => {
      expect(dateRangesOverlap(price(), price({ from: '2026-12-01', to: '2026-12-31' }))).toBe(true);
    });

    it('debe tratar los bordes como inclusivos', () => {
      expect(dateRangesOverlap(price({ from: '2026-12-01', to: '2026-12-10' }), price({ from: '2026-12-10', to: '2026-12-20' }))).toBe(true);
      expect(dateRangesOverlap(price({ from: '2026-12-01', to: '2026-12-09' }), price({ from: '2026-12-10', to: '2026-12-20' }))).toBe(false);
    });

    it('un rango abierto por un lado se cruza si el otro cae dentro', () => {
      expect(dateRangesOverlap(price({ from: '2026-12-01', to: null }), price({ from: null, to: '2026-12-31' }))).toBe(true);
      expect(dateRangesOverlap(price({ from: '2027-01-01', to: null }), price({ from: '2026-12-01', to: '2026-12-31' }))).toBe(false);
    });
  });

  describe('timeWindowsOverlap', () => {
    const slot = (start: string, end: string, days = MON) => ({ days, start, end });

    it('sin franjas (todo el dia) cruza con cualquier lista', () => {
      expect(timeWindowsOverlap([], [slot('08:00', '12:00')])).toBe(true);
      expect(timeWindowsOverlap([slot('08:00', '12:00')], [])).toBe(true);
    });

    it('debe solapar si algun par comparte dia e intervalo', () => {
      expect(timeWindowsOverlap([slot('08:00', '12:00')], [slot('11:00', '13:00')])).toBe(true);
    });

    it('no debe solapar si solo se tocan en el borde o no comparten dia', () => {
      expect(timeWindowsOverlap([slot('08:00', '12:00')], [slot('12:00', '13:00')])).toBe(false);
      expect(timeWindowsOverlap([slot('08:00', '12:00', MON)], [slot('08:00', '12:00', TUE)])).toBe(false);
    });
  });

  describe('pricesOverlap y findPriceOverlap', () => {
    it('debe solapar solo si se cruzan fechas y horarios', () => {
      const fullDay = price({ from: '2026-12-01', to: '2026-12-31' });

      expect(pricesOverlap(fullDay, price({ from: '2026-12-15', to: '2026-12-20', slots: [{ days: MON, start: '08:00', end: '12:00' }] }))).toBe(true);
      expect(pricesOverlap(fullDay, price({ from: '2027-01-01', to: '2027-01-31', slots: [{ days: MON, start: '08:00', end: '12:00' }] }))).toBe(false);
      expect(pricesOverlap(
        price({ slots: [{ days: MON, start: '08:00', end: '12:00' }] }),
        price({ slots: [{ days: MON, start: '12:00', end: '14:00' }] }),
      )).toBe(false);
    });

    it('debe devolver el primer par de indices o null', () => {
      expect(findPriceOverlap([price({ from: '2026-12-01', to: '2026-12-31' }), price({ slots: [{ days: MON, start: '08:00', end: '12:00' }] })])).toEqual([0, 1]);
      expect(findPriceOverlap([
        price({ slots: [{ days: MON, start: '08:00', end: '12:00' }] }),
        price({ slots: [{ days: TUE, start: '08:00', end: '12:00' }] }),
        price({ slots: [{ days: MON, start: '11:00', end: '13:00' }] }),
      ])).toEqual([0, 2]);
      expect(findPriceOverlap([price({ from: '2026-12-01', to: '2026-12-31' }), price({ from: '2027-01-01', to: '2027-01-31' })])).toBeNull();
    });
  });

  describe('validatePrices', () => {
    it('debe rechazar un precio sin fechas ni franjas con INVALID_PRICE e indice', () => {
      const details = expectCode(() => validatePrices([price()]), 'INVALID_PRICE');
      expect(details).toMatchObject({ details: { price_index: 0 } });
    });

    it('debe rechazar from > to con INVALID_PRICE', () => {
      const details = expectCode(() => validatePrices([price({ from: '2026-12-31', to: '2026-12-01' })]), 'INVALID_PRICE');
      expect(details).toMatchObject({ details: { price_index: 0 } });
    });

    it('debe aceptar from == to como un solo dia inclusivo', () => {
      expect(() => validatePrices([price({ from: '2026-12-01', to: '2026-12-01' })])).not.toThrow();
    });

    it('debe rechazar dos precios que se solapan con los indices del par', () => {
      const details = expectCode(() => validatePrices([
        price({ from: '2026-12-01', to: '2026-12-31' }),
        price({ from: '2026-12-15', to: '2027-01-05' }),
      ]), 'PRICE_OVERLAP');
      expect(details).toMatchObject({ details: { prices: [0, 1] } });
    });

    it('debe sumar price_index a INVALID_SLOT y SLOT_OVERLAP sin cambiar su forma', () => {
      const invalid = expectCode(() => validatePrices([
        price({ from: '2026-12-01', to: '2026-12-31' }),
        price({ slots: [{ days: 1, start: '12:00', end: '08:00' }] }),
      ]), 'INVALID_SLOT');
      expect(invalid).toMatchObject({ details: { price_index: 1 } });

      const overlap = expectCode(() => validatePrices([
        price({ from: '2026-12-01', to: '2026-12-31' }),
        price({ slots: [{ days: 1, start: '08:00', end: '12:00' }, { days: 1, start: '11:00', end: '13:00' }] }),
      ]), 'SLOT_OVERLAP');
      expect(overlap).toMatchObject({ details: { slots: [0, 1], price_index: 1 } });
    });

    it('no debe tocar la forma de los errores de franjas de producto', () => {
      const details = expectCode(() => validatePrices([price({ slots: [{ days: 1, start: '08:00', end: '12:00' }, { days: 1, start: '11:00', end: '13:00' }] })]), 'SLOT_OVERLAP');
      expect(details.details.slots).toEqual([0, 1]);
    });
  });

  describe('groupPricesByProduct', () => {
    it('debe agrupar por producto, asociar franjas por price_id y ordenar precios y franjas', () => {
      const grouped = groupPricesByProduct([
        { product_id: 'p1', price_id: 'b', amount: '1200.00', from: '2026-12-01', to: '2026-12-31' },
        { product_id: 'p1', price_id: 'a', amount: '900.00', from: null, to: null },
        { product_id: 'p2', price_id: 'c', amount: '500.00', from: null, to: '2026-01-31' },
      ], [
        { price_id: 'a', days: 64, start: '20:00', end: '24:00' },
        { price_id: 'a', days: 64, start: '18:00', end: '20:00' },
        { price_id: 'c', days: 1, start: '08:00', end: '09:00' },
        { price_id: 'orphan', days: 1, start: '00:00', end: '01:00' },
      ]);

      expect([...grouped.keys()]).toEqual(['p1', 'p2']);
      expect(grouped.get('p1')).toEqual([
        { amount: '900.00', from: null, to: null, slots: [
          { days: 64, start: '18:00', end: '20:00' }, { days: 64, start: '20:00', end: '24:00' },
        ] },
        { amount: '1200.00', from: '2026-12-01', to: '2026-12-31', slots: [] },
      ]);
      expect(grouped.get('p2')).toEqual([
        { amount: '500.00', from: null, to: '2026-01-31', slots: [{ days: 1, start: '08:00', end: '09:00' }] },
      ]);
      expect(grouped.get('missing')).toBeUndefined();
    });

    it('sin links debe devolver un mapa vacio', () => {
      expect(groupPricesByProduct([], [])).toEqual(new Map());
    });
  });

  describe('precio vigente', () => {
    it('fechas sin franjas aplican todo el dia, con bordes inclusivos', () => {
      const p = price({ from: '2026-12-01', to: '2026-12-31' });

      expect(priceApplies(p, '2026-12-01', MON, '00:00')).toBe(true);
      expect(priceApplies(p, '2026-12-31', MON, '23:59')).toBe(true);
      expect(priceApplies(p, '2026-11-30', MON, '12:00')).toBe(false);
      expect(priceApplies(p, '2027-01-01', MON, '12:00')).toBe(false);
    });

    it('franjas sin fechas aplican todos los dias en su horario', () => {
      const p = price({ slots: [{ days: MON | SUN, start: '18:00', end: '20:00' }] });

      expect(priceApplies(p, '2026-12-07', MON, '18:00')).toBe(true);
      expect(priceApplies(p, '2026-12-07', MON, '20:00')).toBe(false);
      expect(priceApplies(p, '2026-12-07', TUE, '19:00')).toBe(false);
    });

    it('un precio vencido nunca aplica', () => {
      const p = price({ from: '2026-01-01', to: '2026-01-31' });

      expect(priceApplies(p, '2026-02-01', MON, '12:00')).toBe(false);
      expect(selectActivePrice([p], '2026-02-01', MON, '12:00')).toBeNull();
      expect(effectivePriceAmount('1500.00', [p], '2026-02-01', MON, '12:00')).toBe('1500.00');
    });

    it('24:00 cubre hasta el ultimo minuto y la franja nocturna en dos tramos cruza el dia', () => {
      const late = price({ slots: [{ days: SUN, start: '20:00', end: '24:00' }] });
      const overnight = price({
        slots: [{ days: SUN, start: '20:00', end: '24:00' }, { days: MON, start: '00:00', end: '02:00' }],
      });

      expect(priceApplies(late, '2026-12-13', SUN, '23:59')).toBe(true);
      expect(priceApplies(late, '2026-12-14', MON, '00:00')).toBe(false);
      expect(priceApplies(overnight, '2026-12-14', MON, '01:00')).toBe(true);
      expect(priceApplies(overnight, '2026-12-14', MON, '02:00')).toBe(false);
    });

    it('debe evaluar con la fecha y hora locales calculadas en DST', () => {
      const instant = new Date('2026-03-08T07:30:00Z'); // 03:30 en Nueva York (salto de 02:00 a 03:00)
      const date = toLocalDate(instant, NY);
      const { dayBit, time } = toLocalParts(instant, NY);

      expect(date).toBe('2026-03-08');
      expect(priceApplies(price({ from: '2026-03-08', to: '2026-03-08', slots: [{ days: SUN, start: '03:00', end: '04:00' }] }), date, dayBit, time)).toBe(true);
      expect(priceApplies(price({ slots: [{ days: SUN, start: '02:00', end: '03:00' }] }), date, dayBit, time)).toBe(false);
    });

    it('debe elegir el condicionado que aplica o el base', () => {
      const prices = [
        price({ amount: '1200.00', from: '2026-12-01', to: '2026-12-31' }),
        price({ amount: '900.00', slots: [{ days: MON, start: '18:00', end: '20:00' }] }),
      ];

      expect(selectActivePrice(prices, '2026-12-07', MON, '19:00')?.amount).toBe('1200.00');
      expect(effectivePriceAmount('1500.00', prices, '2026-12-07', MON, '19:00')).toBe('1200.00');
      expect(effectivePriceAmount('1500.00', prices, '2026-11-07', MON, '19:00')).toBe('900.00');
      expect(effectivePriceAmount('1500.00', prices, '2026-11-07', TUE, '19:00')).toBe('1500.00');
    });
  });

  describe('comparePrices', () => {
    it('debe ordenar from asc (null primero), to asc (null ultimo), monto y franjas', () => {
      const prices = [
        price({ amount: '1200.00', from: '2026-12-01', to: '2026-12-31' }),
        price({ amount: '900.00', from: null, to: null, slots: [{ days: 64, start: '18:00', end: '20:00' }] }),
        price({ amount: '1100.00', from: '2026-12-01', to: null }),
        price({ amount: '1000.00', from: '2026-12-01', to: '2026-12-31' }),
      ];

      expect([...prices].sort(comparePrices).map((p) => p.amount)).toEqual(['900.00', '1000.00', '1200.00', '1100.00']);
      // Determinista ante el mismo conjunto en otro orden.
      expect([...prices].reverse().sort(comparePrices)).toEqual([...prices].sort(comparePrices));
    });
  });
});
