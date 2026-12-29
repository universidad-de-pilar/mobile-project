import {
  comparePriceAmounts,
  comparePrices,
  dateRangesOverlap,
  effectivePriceAmount,
  findPriceOverlap,
  isExpiredPrice,
  isValidCalendarDate,
  parsePriceCents,
  priceApplies,
  priceDisplay,
  pricesOverlap,
  previousPriceAmount,
  selectActivePrice,
  sortPrices,
  timeWindowsOverlap,
  validatePrices,
  type ConditionalPrice,
} from './price-rules';
import { toLocalDate, toLocalParts } from './availability-rules';

const BA = 'America/Argentina/Buenos_Aires';
const NY = 'America/New_York';
const MON = 1,
  TUE = 2,
  SUN = 64;

const price = (extra: Partial<ConditionalPrice> = {}): ConditionalPrice => ({
  amount: '100.00',
  from: null,
  to: null,
  slots: [],
  ...extra,
});

describe('price rules mirror the backend', () => {
  describe('toLocalDate', () => {
    it('devuelve la fecha local de la zona y no la del dispositivo', () => {
      // 02:00Z del martes 8 son las 23:00 del lunes 7 en Buenos Aires.
      expect(toLocalDate(new Date('2026-12-08T02:00:00Z'), BA)).toBe('2026-12-07');
      expect(toLocalDate(new Date('2026-12-08T03:00:00Z'), BA)).toBe('2026-12-08');
    });

    it('aplica DST: la misma hora UTC cae en otra fecha local', () => {
      expect(toLocalDate(new Date('2026-03-08T04:30:00Z'), NY)).toBe('2026-03-07');
      expect(toLocalDate(new Date('2026-03-08T07:30:00Z'), NY)).toBe('2026-03-08');
    });

    it('coincide con toLocalParts en el día local', () => {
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

    it('trata los bordes como inclusivos', () => {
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

    it('sin franjas (todo el día) cruza con cualquier lista', () => {
      expect(timeWindowsOverlap([], [slot('08:00', '12:00')])).toBe(true);
      expect(timeWindowsOverlap([slot('08:00', '12:00')], [])).toBe(true);
    });

    it('solapa si algún par comparte día e intervalo', () => {
      expect(timeWindowsOverlap([slot('08:00', '12:00')], [slot('11:00', '13:00')])).toBe(true);
    });

    it('no solapa si solo se tocan en el borde o no comparten día', () => {
      expect(timeWindowsOverlap([slot('08:00', '12:00')], [slot('12:00', '13:00')])).toBe(false);
      expect(timeWindowsOverlap([slot('08:00', '12:00', MON)], [slot('08:00', '12:00', TUE)])).toBe(false);
    });
  });

  describe('pricesOverlap y findPriceOverlap', () => {
    it('solapa solo si se cruzan fechas y horarios', () => {
      const fullDay = price({ from: '2026-12-01', to: '2026-12-31' });

      expect(pricesOverlap(fullDay, price({ from: '2026-12-15', to: '2026-12-20', slots: [{ days: MON, start: '08:00', end: '12:00' }] }))).toBe(true);
      expect(pricesOverlap(fullDay, price({ from: '2027-01-01', to: '2027-01-31', slots: [{ days: MON, start: '08:00', end: '12:00' }] }))).toBe(false);
      expect(
        pricesOverlap(
          price({ slots: [{ days: MON, start: '08:00', end: '12:00' }] }),
          price({ slots: [{ days: MON, start: '12:00', end: '14:00' }] }),
        ),
      ).toBe(false);
    });

    it('devuelve el primer par de índices o null', () => {
      expect(findPriceOverlap([price({ from: '2026-12-01', to: '2026-12-31' }), price({ slots: [{ days: MON, start: '08:00', end: '12:00' }] })])).toEqual([0, 1]);
      expect(
        findPriceOverlap([
          price({ slots: [{ days: MON, start: '08:00', end: '12:00' }] }),
          price({ slots: [{ days: TUE, start: '08:00', end: '12:00' }] }),
          price({ slots: [{ days: MON, start: '11:00', end: '13:00' }] }),
        ]),
      ).toEqual([0, 2]);
      expect(findPriceOverlap([price({ from: '2026-12-01', to: '2026-12-31' }), price({ from: '2027-01-01', to: '2027-01-31' })])).toBeNull();
    });
  });

  describe('validatePrices devuelve el aviso local', () => {
    it('rechaza un precio sin fechas ni franjas con el índice', () => {
      expect(validatePrices([price()])).toEqual({ type: 'invalid_price', index: 0 });
    });

    it('rechaza from > to', () => {
      expect(validatePrices([price({ from: '2026-12-31', to: '2026-12-01' })])).toEqual({
        type: 'invalid_price',
        index: 0,
      });
    });

    it('acepta from == to como un solo día inclusivo', () => {
      expect(validatePrices([price({ from: '2026-12-01', to: '2026-12-01' })])).toBeNull();
    });

    it('rechaza dos precios que se solapan con los índices del par', () => {
      expect(
        validatePrices([
          price({ from: '2026-12-01', to: '2026-12-31' }),
          price({ from: '2026-12-15', to: '2027-01-05' }),
        ]),
      ).toEqual({ type: 'price_overlap', pair: [0, 1] });
    });

    it('señala la franja inválida y el solape de franjas con el índice del precio', () => {
      expect(
        validatePrices([
          price({ from: '2026-12-01', to: '2026-12-31' }),
          price({ slots: [{ days: 1, start: '12:00', end: '08:00' }] }),
        ]),
      ).toEqual({ type: 'slot', index: 1, code: 'invalid_slot' });

      expect(
        validatePrices([
          price({ from: '2026-12-01', to: '2026-12-31' }),
          price({
            slots: [
              { days: 1, start: '08:00', end: '12:00' },
              { days: 1, start: '11:00', end: '13:00' },
            ],
          }),
        ]),
      ).toEqual({ type: 'slot', index: 1, code: 'slot_overlap' });
    });

    it('respeta el orden del backend: el precio inválido anterior gana sobre la franja del siguiente', () => {
      expect(
        validatePrices([
          price(),
          price({ slots: [{ days: 1, start: '12:00', end: '08:00' }] }),
        ]),
      ).toEqual({ type: 'invalid_price', index: 0 });
    });

    it('un conjunto válido devuelve null', () => {
      expect(
        validatePrices([
          price({ slots: [{ days: MON, start: '08:00', end: '12:00' }] }),
          price({ slots: [{ days: MON, start: '18:00', end: '20:00' }] }),
        ]),
      ).toBeNull();
    });
  });

  describe('precio vigente', () => {
    it('fechas sin franjas aplican todo el día, con bordes inclusivos', () => {
      const p = price({ from: '2026-12-01', to: '2026-12-31' });

      expect(priceApplies(p, '2026-12-01', MON, '00:00')).toBe(true);
      expect(priceApplies(p, '2026-12-31', MON, '23:59')).toBe(true);
      expect(priceApplies(p, '2026-11-30', MON, '12:00')).toBe(false);
      expect(priceApplies(p, '2027-01-01', MON, '12:00')).toBe(false);
    });

    it('franjas sin fechas aplican todos los días en su horario', () => {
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

    it('24:00 cubre hasta el último minuto y la franja nocturna en dos tramos cruza el día', () => {
      const late = price({ slots: [{ days: SUN, start: '20:00', end: '24:00' }] });
      const overnight = price({
        slots: [
          { days: SUN, start: '20:00', end: '24:00' },
          { days: MON, start: '00:00', end: '02:00' },
        ],
      });

      expect(priceApplies(late, '2026-12-13', SUN, '23:59')).toBe(true);
      expect(priceApplies(late, '2026-12-14', MON, '00:00')).toBe(false);
      expect(priceApplies(overnight, '2026-12-14', MON, '01:00')).toBe(true);
      expect(priceApplies(overnight, '2026-12-14', MON, '02:00')).toBe(false);
    });

    it('evalúa con la fecha y hora locales calculadas en DST', () => {
      const instant = new Date('2026-03-08T07:30:00Z'); // 03:30 en Nueva York (salto de 02:00 a 03:00)
      const date = toLocalDate(instant, NY);
      const { dayBit, time } = toLocalParts(instant, NY);

      expect(date).toBe('2026-03-08');
      expect(priceApplies(price({ from: '2026-03-08', to: '2026-03-08', slots: [{ days: SUN, start: '03:00', end: '04:00' }] }), date, dayBit, time)).toBe(true);
      expect(priceApplies(price({ slots: [{ days: SUN, start: '02:00', end: '03:00' }] }), date, dayBit, time)).toBe(false);
    });

    it('elige el condicionado que aplica o el base', () => {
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

  describe('comparePrices y sortPrices', () => {
    it('ordena from asc (null primero), to asc (null último), monto y franjas', () => {
      const prices = [
        price({ amount: '1200.00', from: '2026-12-01', to: '2026-12-31' }),
        price({ amount: '900.00', from: null, to: null, slots: [{ days: 64, start: '18:00', end: '20:00' }] }),
        price({ amount: '1100.00', from: '2026-12-01', to: null }),
        price({ amount: '1000.00', from: '2026-12-01', to: '2026-12-31' }),
      ];

      expect([...prices].sort(comparePrices).map((p) => p.amount)).toEqual(['900.00', '1000.00', '1200.00', '1100.00']);
      // Determinista ante el mismo conjunto en otro orden y sin mutar la lista.
      expect([...prices].reverse().sort(comparePrices)).toEqual([...prices].sort(comparePrices));
      expect(sortPrices(prices).map((p) => p.amount)).toEqual(['900.00', '1000.00', '1200.00', '1100.00']);
      expect(prices[0].amount).toBe('1200.00');
    });
  });

  describe('isExpiredPrice (badge del editor)', () => {
    it('marca vencido solo cuando la fecha de fin quedó antes de hoy', () => {
      expect(isExpiredPrice(price({ to: '2026-12-06' }), '2026-12-07')).toBe(true);
      expect(isExpiredPrice(price({ to: '2026-12-07' }), '2026-12-07')).toBe(false);
      expect(isExpiredPrice(price({ to: '2026-12-08' }), '2026-12-07')).toBe(false);
      expect(isExpiredPrice(price({ to: null }), '2026-12-07')).toBe(false);
    });
  });

  describe('precio anterior tachado', () => {
    it('convierte montos decimales a centavos y compara numéricamente', () => {
      expect(parsePriceCents('1500.00')).toBe(150000);
      expect(parsePriceCents('10.5')).toBe(1050);
      expect(parsePriceCents('9.90')).toBe(990);
      expect(parsePriceCents('abc')).toBeNull();
      expect(comparePriceAmounts('9.90', '10.00')).toBe(-1);
      expect(comparePriceAmounts('10.5', '10.50')).toBe(0);
      expect(comparePriceAmounts('10.01', '10.00')).toBe(1);
      expect(comparePriceAmounts('10.00', 'x')).toBeNull();
    });

    it('solo devuelve el base cuando se pidió y el vigente es estrictamente menor', () => {
      expect(previousPriceAmount('1500.00', '1200.00', true)).toBe('1500.00');
      expect(previousPriceAmount('1500.00', '1500.00', true)).toBeNull();
      expect(previousPriceAmount('1500.00', '1800.00', true)).toBeNull();
      expect(previousPriceAmount('1500.00', '1200.00', false)).toBeNull();
      expect(previousPriceAmount('10.00', '9.90', true)).toBe('10.00');
    });

    it('arma los textos y la etiqueta accesible del precio', () => {
      expect(priceDisplay({ basePrice: '1500.00', effectivePrice: '1200.00', showPreviousPrice: true })).toEqual({
        current: '$1.200',
        previous: '$1.500',
        accessibilityLabel: 'Antes $1.500, ahora $1.200',
      });
      expect(priceDisplay({ basePrice: '1500.00', effectivePrice: '1500.00', showPreviousPrice: true })).toEqual({
        current: '$1.500',
        previous: null,
        accessibilityLabel: null,
      });
      expect(priceDisplay({ basePrice: '1500.00', effectivePrice: '1800.00', showPreviousPrice: true }).previous).toBeNull();
      expect(priceDisplay({ basePrice: '1500.00', effectivePrice: '1200.00', showPreviousPrice: false }).previous).toBeNull();
    });

    it('mantiene "Desde" coherente en productos con variantes', () => {
      expect(
        priceDisplay({ basePrice: '1500.00', effectivePrice: '1200.00', showPreviousPrice: true, from: true }),
      ).toEqual({
        current: 'Desde $1.200',
        previous: 'Desde $1.500',
        accessibilityLabel: 'Antes desde $1.500, ahora desde $1.200',
      });
      expect(
        priceDisplay({ basePrice: '1500.00', effectivePrice: '1200.00', showPreviousPrice: false, from: true }),
      ).toEqual({ current: 'Desde $1.200', previous: null, accessibilityLabel: null });
    });
  });
});
