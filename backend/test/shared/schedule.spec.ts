import {
  compareSlots, findOverlap, isValidAvailabilitySlot, isValidSlot, isWithinSlots, nextOpeningAt, slotsOverlap, toLocalParts,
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

  describe('nextOpeningAt', () => {
    const BA = 'America/Argentina/Buenos_Aires';
    const NY = 'America/New_York';

    it('sin franjas devuelve null porque el local siempre esta abierto', () => {
      expect(nextOpeningAt([], new Date('2026-12-07T15:00:00Z'), BA)).toBeNull();
    });

    it('abre mas tarde el mismo dia', () => {
      // Lunes 07:00 en Buenos Aires; abre lunes 08:00 (11:00Z).
      const next = nextOpeningAt([{ days: MON, start: '08:00', end: '12:00' }], new Date('2026-12-07T10:00:00Z'), BA);

      expect(next?.toISOString()).toBe('2026-12-07T11:00:00.000Z');
    });

    it('pasa al dia siguiente y da la vuelta la semana', () => {
      // Sabado 13:00 en Buenos Aires; solo abre lunes 08:00 -> lunes 14 08:00 (11:00Z).
      const next = nextOpeningAt([{ days: MON, start: '08:00', end: '12:00' }], new Date('2026-12-12T16:00:00Z'), BA);

      expect(next?.toISOString()).toBe('2026-12-14T11:00:00.000Z');
    });

    it('franja nocturna en dos filas: 24:00 y 00:00 contiguas no cuentan como cerrado', () => {
      const slots = [
        { days: MON, start: '20:00', end: '24:00' },
        { days: TUE, start: '00:00', end: '02:00' },
      ];

      // Martes 00:00 local (03:00Z) y 01:59 local (04:59Z) siguen abiertos.
      expect(isWithinSlots(slots, TUE, '00:00')).toBe(true);
      expect(isWithinSlots(slots, TUE, '01:59')).toBe(true);
      // Cerrado el martes 02:00; reabre el lunes siguiente 20:00 (2026-12-14 23:00Z).
      expect(isWithinSlots(slots, TUE, '02:00')).toBe(false);
      expect(nextOpeningAt(slots, new Date('2026-12-08T05:00:00Z'), BA)?.toISOString())
        .toBe('2026-12-14T23:00:00.000Z');
    });

    it('aplica el adelanto de DST al convertir la hora local de apertura', () => {
      // Domingo 2026-03-08 00:00 EST (05:00Z); abre 03:00 EDT (07:00Z, no 08:00Z).
      const next = nextOpeningAt([{ days: SUN, start: '03:00', end: '06:00' }], new Date('2026-03-08T05:00:00Z'), NY);

      expect(next?.toISOString()).toBe('2026-03-08T07:00:00.000Z');
    });

    it('una apertura en el hueco de DST empieza cuando el reloj alcanza esa hora', () => {
      // 02:30 no existe el 2026-03-08 en Nueva York: el reloj salta a 03:00 EDT (07:00Z).
      const next = nextOpeningAt([{ days: SUN, start: '02:30', end: '06:00' }], new Date('2026-03-08T05:00:00Z'), NY);

      expect(next?.toISOString()).toBe('2026-03-08T07:00:00.000Z');
      expect(isWithinSlots([{ days: SUN, start: '02:30', end: '06:00' }], SUN, '03:00')).toBe(true);
    });

    it('descarta una apertura en el hueco de DST si el fin de la franja queda antes de que el reloj la alcance', () => {
      // 02:30-03:00 no existe el 2026-03-08 en Nueva York: el reloj salta a 03:00 (fin exclusivo).
      // El siguiente domingo 2026-03-15 abre 02:30 EDT (06:30Z).
      const next = nextOpeningAt([{ days: SUN, start: '02:30', end: '03:00' }], new Date('2026-03-08T05:00:00Z'), NY);

      expect(next?.toISOString()).toBe('2026-03-15T06:30:00.000Z');
    });

    it('descarta el hueco de DST y busca hasta catorce dias cuando el domingo saltado cae a seis dias', () => {
      // Lunes 2026-03-02 10:00 EST: el domingo 2026-03-08 cae en el offset 6 y se saltea por DST.
      // La proxima apertura es el domingo 2026-03-15 02:30 EDT (06:30Z), en el offset 13.
      const next = nextOpeningAt([{ days: SUN, start: '02:30', end: '03:00' }], new Date('2026-03-02T15:00:00Z'), NY);

      expect(next?.toISOString()).toBe('2026-03-15T06:30:00.000Z');
    });

    it('descarta una franja semanal saltada por DST y busca mas alla de siete dias', () => {
      // En America/Santiago el 2026-09-06 salta de 00:00 a 01:00; la franja 00:00-00:30 se pierde.
      // El sabado 2026-09-05 16:00 local; la proxima apertura es el domingo 2026-09-13 00:00 (03:00Z).
      const next = nextOpeningAt(
        [{ days: SUN, start: '00:00', end: '00:30' }], new Date('2026-09-05T20:00:00Z'), 'America/Santiago',
      );

      expect(next?.toISOString()).toBe('2026-09-13T03:00:00.000Z');
    });

    it('en el retroceso de DST respeta la primera y la segunda vez que se repite la hora', () => {
      const slots = [{ days: SUN, start: '01:30', end: '03:00' }];

      // 00:30 EDT -> primera 01:30 EDT (05:30Z).
      expect(nextOpeningAt(slots, new Date('2026-11-01T04:30:00Z'), NY)?.toISOString())
        .toBe('2026-11-01T05:30:00.000Z');
      // 01:10 EST, ya pasada la primera 01:30 -> segunda 01:30 EST (06:30Z).
      expect(nextOpeningAt(slots, new Date('2026-11-01T06:10:00Z'), NY)?.toISOString())
        .toBe('2026-11-01T06:30:00.000Z');
    });
  });
});
