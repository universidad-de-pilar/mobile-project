import {
  compareSlots, findOverlap, isValidAvailabilitySlot, isValidSlot, isWithinSlots, slotsOverlap, toLocalParts,
} from 'src/shared/domain/schedule';

const MON = 1, TUE = 2, SAT = 32, SUN = 64;

describe('shared schedule rules', () => {
  describe('isValidSlot (regla de pantallas, sin cambios)', () => {
    it.each([
      [{ days: 1, start: '08:00', end: '08:01' }, true],
      [{ days: 127, start: '00:00', end: '23:59' }, true],
      [{ days: 1, start: '12:00', end: '12:00' }, false],
      [{ days: 1, start: '12:00', end: '08:00' }, false],
      [{ days: 0, start: '08:00', end: '12:00' }, false],
      [{ days: 128, start: '08:00', end: '12:00' }, false],
    ])('%j -> %s', (candidate, expected) => {
      expect(isValidSlot(candidate)).toBe(expected);
    });
  });

  describe('isValidAvailabilitySlot', () => {
    it.each([
      [{ days: 1, start: '08:00', end: '12:00' }, true],
      [{ days: 96, start: '20:00', end: '24:00' }, true],
      [{ days: 127, start: '00:00', end: '24:00' }, true],
      [{ days: 1, start: '24:00', end: '24:00' }, false],
      [{ days: 1, start: '08:00', end: '08:00' }, false],
      [{ days: 1, start: '12:00', end: '08:00' }, false],
      [{ days: 1, start: '8:00', end: '12:00' }, false],
      [{ days: 1, start: '08:00', end: '25:00' }, false],
      [{ days: 0, start: '08:00', end: '12:00' }, false],
      [{ days: 128, start: '08:00', end: '12:00' }, false],
    ])('%j -> %s', (candidate, expected) => {
      expect(isValidAvailabilitySlot(candidate)).toBe(expected);
    });
  });

  describe('slotsOverlap', () => {
    it('debe solapar si comparten un dia y los intervalos se cruzan', () => {
      expect(slotsOverlap({ days: MON | TUE, start: '08:00', end: '12:00' }, { days: TUE, start: '11:00', end: '14:00' })).toBe(true);
    });

    it('no debe solapar si solo se tocan en el borde (fin exclusivo)', () => {
      expect(slotsOverlap({ days: MON, start: '08:00', end: '12:00' }, { days: MON, start: '12:00', end: '14:00' })).toBe(false);
    });

    it('no debe solapar si no comparten dia aunque el horario coincida', () => {
      expect(slotsOverlap({ days: MON, start: '08:00', end: '12:00' }, { days: SAT, start: '08:00', end: '12:00' })).toBe(false);
    });

    it('debe tratar 24:00 como fin del dia al solapar', () => {
      expect(slotsOverlap({ days: MON, start: '20:00', end: '24:00' }, { days: MON, start: '23:00', end: '23:59' })).toBe(true);
    });
  });

  describe('findOverlap', () => {
    it('debe devolver null sin solapes y los indices del primer par con solape', () => {
      expect(findOverlap([])).toBeNull();
      expect(findOverlap([{ days: MON, start: '08:00', end: '12:00' }, { days: MON, start: '12:00', end: '18:00' }])).toBeNull();
      expect(findOverlap([
        { days: MON, start: '08:00', end: '12:00' },
        { days: TUE, start: '08:00', end: '12:00' },
        { days: MON, start: '11:00', end: '13:00' },
      ])).toEqual([0, 2]);
    });
  });

  describe('compareSlots', () => {
    it('debe ordenar por days, start y end', () => {
      const slots = [
        { days: 96, start: '20:00', end: '24:00' },
        { days: 1, start: '12:00', end: '15:00' },
        { days: 1, start: '08:00', end: '12:00' },
      ];
      expect([...slots].sort(compareSlots)).toEqual([
        { days: 1, start: '08:00', end: '12:00' },
        { days: 1, start: '12:00', end: '15:00' },
        { days: 96, start: '20:00', end: '24:00' },
      ]);
    });
  });

  describe('toLocalParts', () => {
    it('debe mapear lunes=1 ... domingo=64 y la hora local de la zona', () => {
      // 2026-12-07 es lunes; 15:00Z en Buenos Aires (UTC-3) son las 12:00.
      expect(toLocalParts(new Date('2026-12-07T15:00:00Z'), 'America/Argentina/Buenos_Aires')).toEqual({ dayBit: MON, time: '12:00' });
      expect(toLocalParts(new Date('2026-12-08T15:00:00Z'), 'America/Argentina/Buenos_Aires')).toEqual({ dayBit: TUE, time: '12:00' });
      expect(toLocalParts(new Date('2026-12-13T15:00:00Z'), 'America/Argentina/Buenos_Aires')).toEqual({ dayBit: SUN, time: '12:00' });
    });

    it('debe devolver 00:00 en la medianoche (hourCycle h23)', () => {
      expect(toLocalParts(new Date('2026-12-08T03:00:00Z'), 'America/Argentina/Buenos_Aires')).toEqual({ dayBit: TUE, time: '00:00' });
    });

    it('debe aplicar DST de America/New_York (adelanto de primavera)', () => {
      // 2026-03-08: a las 02:00 locales el reloj salta a las 03:00 (EST -5 -> EDT -4).
      expect(toLocalParts(new Date('2026-03-08T06:59:00Z'), 'America/New_York').time).toBe('01:59');
      expect(toLocalParts(new Date('2026-03-08T07:00:00Z'), 'America/New_York').time).toBe('03:00');
    });

    it('debe resolver la hora ambigua del retroceso de otono con la eleccion de Intl', () => {
      // 2026-11-01: 01:30 ocurre dos veces; la hora de pared es la misma.
      expect(toLocalParts(new Date('2026-11-01T05:30:00Z'), 'America/New_York').time).toBe('01:30');
      expect(toLocalParts(new Date('2026-11-01T06:30:00Z'), 'America/New_York').time).toBe('01:30');
    });
  });

  describe('isWithinSlots', () => {
    const slots = [{ days: MON, start: '08:00', end: '12:00' }];

    it('debe incluir el inicio y excluir el fin', () => {
      expect(isWithinSlots(slots, MON, '08:00')).toBe(true);
      expect(isWithinSlots(slots, MON, '11:59')).toBe(true);
      expect(isWithinSlots(slots, MON, '12:00')).toBe(false);
    });

    it('debe exigir que el dia este en la mascara', () => {
      expect(isWithinSlots(slots, TUE, '09:00')).toBe(false);
    });

    it('sin franjas siempre esta dentro', () => {
      expect(isWithinSlots([], TUE, '03:00')).toBe(true);
    });

    it('una franja 20:00-24:00 cubre hasta el ultimo minuto del dia', () => {
      expect(isWithinSlots([{ days: MON, start: '20:00', end: '24:00' }], MON, '23:59')).toBe(true);
      expect(isWithinSlots([{ days: MON, start: '20:00', end: '24:00' }], MON, '00:00')).toBe(false);
    });
  });
});
