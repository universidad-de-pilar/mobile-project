import {
  END_TIME_RE,
  TIME_RE,
  availabilityText,
  compareSlots,
  effectiveAvailabilityText,
  effectiveSlots,
  findOverlap,
  isAvailableAtLocalParts,
  isAvailableNow,
  isValidAvailabilitySlot,
  isWithinSlots,
  nightEndOptions,
  nightSlots,
  slotLimitMessage,
  slotsFromSelection,
  slotsIntersect,
  slotsOverlap,
  sortSlots,
  toLocalParts,
  type AvailabilitySlot,
} from './availability-rules';

const slot = (days: number, start: string, end: string): AvailabilitySlot => ({ days, start, end });

// Hora local de Buenos Aires (UTC-3): el instante UTC se corre tres horas.
const AT = (iso: string) => new Date(iso);
const BA = 'America/Argentina/Buenos_Aires';

describe('time format mirrors the backend', () => {
  it('accepts 00:00..23:59 for a start and also 24:00 for an end', () => {
    for (const t of ['00:00', '07:30', '23:59']) expect(TIME_RE.test(t)).toBe(true);
    expect(TIME_RE.test('24:00')).toBe(false);
    expect(TIME_RE.test('8:00')).toBe(false);
    expect(TIME_RE.test('08:60')).toBe(false);
    expect(END_TIME_RE.test('24:00')).toBe(true);
    expect(END_TIME_RE.test('23:59')).toBe(true);
    expect(END_TIME_RE.test('24:01')).toBe(false);
  });
});

describe('isValidAvailabilitySlot', () => {
  it('accepts a normal slot and one ending at 24:00', () => {
    expect(isValidAvailabilitySlot(slot(31, '08:00', '12:00'))).toBe(true);
    expect(isValidAvailabilitySlot(slot(127, '20:00', '24:00'))).toBe(true);
  });

  it('rejects days outside 1..127, bad times and an end not after the start', () => {
    expect(isValidAvailabilitySlot(slot(0, '08:00', '12:00'))).toBe(false);
    expect(isValidAvailabilitySlot(slot(128, '08:00', '12:00'))).toBe(false);
    expect(isValidAvailabilitySlot(slot(1, '8:00', '12:00'))).toBe(false);
    expect(isValidAvailabilitySlot(slot(1, '08:00', '24:01'))).toBe(false);
    expect(isValidAvailabilitySlot(slot(1, '24:00', '24:01'))).toBe(false);
    expect(isValidAvailabilitySlot(slot(1, '12:00', '12:00'))).toBe(false);
    expect(isValidAvailabilitySlot(slot(1, '12:00', '08:00'))).toBe(false);
  });
});

describe('slotsOverlap', () => {
  it('overlaps on a shared day and crossing times, but not when contiguous', () => {
    expect(slotsOverlap(slot(1, '08:00', '12:00'), slot(1, '11:00', '13:00'))).toBe(true);
    expect(slotsOverlap(slot(1, '08:00', '12:00'), slot(1, '12:00', '14:00'))).toBe(false);
    expect(slotsOverlap(slot(1, '08:00', '12:00'), slot(2, '10:00', '11:00'))).toBe(false);
    expect(slotsOverlap(slot(3, '08:00', '12:00'), slot(2, '10:00', '11:00'))).toBe(true);
    // El tramo de noche y la madrugada del mismo día no se pisan.
    expect(slotsOverlap(slot(96, '20:00', '24:00'), slot(96, '00:00', '02:00'))).toBe(false);
  });

  it('findOverlap returns the first pair or null', () => {
    expect(findOverlap([slot(1, '08:00', '12:00'), slot(2, '08:00', '12:00')])).toBeNull();
    expect(findOverlap([slot(1, '08:00', '12:00'), slot(1, '12:00', '14:00'), slot(1, '13:00', '15:00')])).toEqual([1, 2]);
    expect(findOverlap([])).toBeNull();
  });
});

describe('sortSlots / compareSlots', () => {
  it('sorts by days, then start, then end without mutating the input', () => {
    const input = [slot(96, '20:00', '24:00'), slot(127, '08:00', '12:00'), slot(31, '08:00', '12:00')];
    expect(sortSlots(input).map((s) => s.days)).toEqual([31, 96, 127]);
    expect(input[0].days).toBe(96);
    expect(compareSlots(slot(1, '08:00', '09:00'), slot(1, '08:00', '10:00'))).toBeLessThan(0);
  });
});

describe('toLocalParts', () => {
  it('maps Monday to 1 ... Sunday to 64', () => {
    // Semana del 7 al 13 de diciembre de 2026; 15:00Z es mediodía en Buenos Aires.
    const week = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
    expect(week.map((day) => toLocalParts(AT(`${day}T15:00:00Z`), BA).dayBit)).toEqual([1, 2, 4, 8, 16, 32, 64]);
  });

  it('uses the h23 cycle: local midnight is 00:00, not 24:00', () => {
    expect(toLocalParts(AT('2026-12-06T03:00:00Z'), BA)).toEqual({ dayBit: 64, time: '00:00' });
  });

  it('applies the zone rules, including DST in America/New_York', () => {
    // 08/03/2026 02:00 local: el reloj salta a las 03:00.
    expect(toLocalParts(AT('2026-03-08T06:59:00Z'), 'America/New_York')).toEqual({ dayBit: 64, time: '01:59' });
    expect(toLocalParts(AT('2026-03-08T07:00:00Z'), 'America/New_York')).toEqual({ dayBit: 64, time: '03:00' });
    // 01/11/2026: la hora 01:00 se repite; Intl elige un offset canónico.
    expect(toLocalParts(AT('2026-11-01T05:59:00Z'), 'America/New_York')).toEqual({ dayBit: 64, time: '01:59' });
    expect(toLocalParts(AT('2026-11-01T06:00:00Z'), 'America/New_York')).toEqual({ dayBit: 64, time: '01:00' });
  });
});

describe('isWithinSlots', () => {
  it('treats an empty list as always inside', () => {
    expect(isWithinSlots([], 1, '03:00')).toBe(true);
  });

  it('is inclusive at the start and exclusive at the end', () => {
    const slots = [slot(1, '08:00', '12:00')];
    expect(isWithinSlots(slots, 1, '08:00')).toBe(true);
    expect(isWithinSlots(slots, 1, '11:59')).toBe(true);
    expect(isWithinSlots(slots, 1, '12:00')).toBe(false);
    expect(isWithinSlots(slots, 1, '07:59')).toBe(false);
    expect(isWithinSlots(slots, 2, '09:00')).toBe(false);
  });

  it('a slot ending at 24:00 covers until the last minute of the day', () => {
    const slots = [slot(64, '20:00', '24:00')];
    expect(isWithinSlots(slots, 64, '23:59')).toBe(true);
    expect(isWithinSlots(slots, 64, '00:00')).toBe(false);
  });
});

describe('effective availability (category AND product)', () => {
  const input = (is_available: boolean, categorySlots: AvailabilitySlot[], productSlots: AvailabilitySlot[]) => ({
    is_available,
    categorySlots,
    productSlots,
  });
  const at = (iso: string) => isAvailableNow(input(true, [], [slot(1, '08:00', '12:00')]), AT(iso), BA);

  it('the manual toggle wins over any schedule', () => {
    expect(isAvailableNow(input(false, [], []), AT('2026-12-07T15:00:00Z'), BA)).toBe(false);
  });

  it('with no slots anywhere it is always available', () => {
    expect(isAvailableNow(input(true, [], []), AT('2026-12-07T03:00:00Z'), BA)).toBe(true);
  });

  it('borders: exactly at the start is inside, exactly at the end is outside', () => {
    expect(at('2026-12-07T11:00:00Z')).toBe(true); // 08:00 en Buenos Aires
    expect(at('2026-12-07T10:59:00Z')).toBe(false); // 07:59
    expect(at('2026-12-07T15:00:00Z')).toBe(false); // 12:00
    expect(at('2026-12-07T14:59:00Z')).toBe(true); // 11:59
  });

  it('intersects the category window with the product window', () => {
    const both = input(true, [slot(127, '08:00', '12:00')], [slot(127, '10:00', '14:00')]);
    expect(isAvailableNow(both, AT('2026-12-07T12:00:00Z'), BA)).toBe(false); // 09:00: solo categoria
    expect(isAvailableNow(both, AT('2026-12-07T14:00:00Z'), BA)).toBe(true); // 11:00: ambas
    expect(isAvailableNow(both, AT('2026-12-07T16:00:00Z'), BA)).toBe(false); // 13:00: solo producto
  });

  it('accepts local parts already computed', () => {
    const product = input(true, [], [slot(1, '08:00', '12:00')]);
    expect(isAvailableAtLocalParts(product, { dayBit: 1, time: '09:00' })).toBe(true);
    expect(isAvailableAtLocalParts(product, { dayBit: 2, time: '09:00' })).toBe(false);
  });

  it('covers a night schedule split in two slots across the day change', () => {
    // Sábado y domingo 20:00-02:00 => sáb+dom 20:00-24:00 y dom+lun 00:00-02:00.
    const night = [...nightSlots(96, '20:00', '02:00')];
    const runs = (iso: string) => isAvailableNow(input(true, [], night), AT(iso), BA);
    expect(runs('2026-12-07T02:00:00Z')).toBe(true); // domingo 23:00
    expect(runs('2026-12-07T03:30:00Z')).toBe(true); // lunes 00:30
    expect(runs('2026-12-05T04:00:00Z')).toBe(false); // sábado 01:00: no es madrugada de la franja
    expect(runs('2026-12-07T03:00:00Z')).toBe(true); // lunes 00:00 (borde de inicio)
    expect(runs('2026-12-07T05:00:00Z')).toBe(false); // lunes 02:00 (borde de fin)
  });

  it('evaluates with the zone of the store, not the device one', () => {
    const lateSunday = input(true, [], [slot(64, '23:00', '24:00')]);
    // 02:30Z del lunes es domingo 23:30 en Buenos Aires y lunes 02:30 en UTC.
    expect(isAvailableNow(lateSunday, AT('2026-12-07T02:30:00Z'), BA)).toBe(true);
    expect(isAvailableNow(lateSunday, AT('2026-12-07T02:30:00Z'), 'UTC')).toBe(false);
  });
});

describe('availabilityText', () => {
  it('is null without slots', () => {
    expect(availabilityText([])).toBeNull();
  });

  it('formats every day, partial days and 24:00', () => {
    expect(availabilityText([slot(127, '08:00', '12:00')])).toBe('Disponible de 8:00 a 12:00');
    expect(availabilityText([slot(31, '08:00', '12:00')])).toBe('Disponible de Lun a Vie, 8:00 a 12:00');
    expect(availabilityText([slot(31, '20:00', '24:00')])).toBe('Disponible de Lun a Vie, 20:00 a 24:00');
  });

  it('shows the first slot in contract order and counts the rest', () => {
    expect(availabilityText([slot(96, '20:00', '24:00'), slot(127, '08:00', '12:00')])).toBe(
      'Disponible de Fin de semana, 20:00 a 24:00 (y 1 horario más)',
    );
    expect(
      availabilityText([slot(31, '08:00', '12:00'), slot(31, '20:00', '23:00'), slot(96, '10:00', '14:00')]),
    ).toBe('Disponible de Lun a Vie, 8:00 a 12:00 (y 2 horarios más)');
  });
});

describe('nightSlots', () => {
  it('splits a night span and rotates the days one bit forward', () => {
    expect(nightSlots(96, '20:00', '02:00')).toEqual([slot(96, '20:00', '24:00'), slot(65, '00:00', '02:00')]);
  });

  it('works for other night spans (21:00-03:00 and 19:00-01:00)', () => {
    expect(nightSlots(31, '21:00', '03:00')).toEqual([slot(31, '21:00', '24:00'), slot(62, '00:00', '03:00')]);
    expect(nightSlots(31, '19:00', '01:00')).toEqual([slot(31, '19:00', '24:00'), slot(62, '00:00', '01:00')]);
  });

  it('rotates Sunday (64) to Monday (1), Friday (16) to Saturday (32) and every day to every day', () => {
    expect(nightSlots(64, '20:00', '02:00')[1].days).toBe(1);
    expect(nightSlots(16, '20:00', '02:00')[1].days).toBe(32);
    expect(nightSlots(127, '20:00', '02:00')).toEqual([slot(127, '20:00', '24:00'), slot(127, '00:00', '02:00')]);
  });

  it('produces valid, non-overlapping slots that never cross midnight', () => {
    const pair = nightSlots(31, '18:00', '01:00');
    expect(pair.every(isValidAvailabilitySlot)).toBe(true);
    expect(findOverlap(pair)).toBeNull();
  });
});

describe('nightEndOptions', () => {
  it('offers 30-minute ends after 00:00 and before the start', () => {
    const options = nightEndOptions('20:00');
    expect(options[0]).toBe('00:30');
    expect(options.at(-1)).toBe('19:30');
    expect(options).toContain('02:00');
    expect(options).not.toContain('00:00');
    expect(options).not.toContain('20:00');
  });

  it('runs out for a start at or before 00:30', () => {
    expect(nightEndOptions('00:00')).toEqual([]);
    expect(nightEndOptions('00:30')).toEqual([]);
    expect(nightEndOptions('01:00')).toEqual(['00:30']);
  });
});

describe('slotsFromSelection', () => {
  it('returns one slot by default and the night pair when crossing midnight', () => {
    expect(slotsFromSelection({ days: 31, start: '08:00', end: '12:00' })).toEqual([slot(31, '08:00', '12:00')]);
    expect(slotsFromSelection({ days: 96, start: '20:00', end: '02:00', crossesMidnight: true })).toEqual([
      slot(96, '20:00', '24:00'),
      slot(65, '00:00', '02:00'),
    ]);
  });

  it('never builds a night pair when 00:00 < end < start does not hold (R2)', () => {
    // Fin posterior al inicio: la franja simple sigue siendo válida.
    expect(slotsFromSelection({ days: 31, start: '08:00', end: '12:00', crossesMidnight: true })).toEqual([
      slot(31, '08:00', '12:00'),
    ]);
    // Fin 00:00 o igual al inicio: no se inventa la madrugada del día siguiente.
    expect(slotsFromSelection({ days: 31, start: '20:00', end: '00:00', crossesMidnight: true })).toEqual([
      slot(31, '20:00', '00:00'),
    ]);
    expect(slotsFromSelection({ days: 31, start: '20:00', end: '20:00', crossesMidnight: true })).toEqual([
      slot(31, '20:00', '20:00'),
    ]);
  });
});

describe('slotsIntersect (F2-N1)', () => {
  it('is false with an empty side or no shared day/time', () => {
    expect(slotsIntersect([], [slot(1, '08:00', '12:00')])).toBe(false);
    expect(slotsIntersect([slot(1, '08:00', '12:00')], [slot(2, '08:00', '12:00')])).toBe(false);
    expect(slotsIntersect([slot(1, '08:00', '12:00')], [slot(1, '12:00', '14:00')])).toBe(false);
  });

  it('is true when any pair overlaps', () => {
    expect(slotsIntersect([slot(1, '08:00', '12:00')], [slot(1, '11:00', '14:00')])).toBe(true);
    expect(slotsIntersect([slot(127, '20:00', '24:00')], [slot(96, '21:00', '22:00')])).toBe(true);
  });
});

describe('effectiveSlots (product ∩ category)', () => {
  it('intersects days with AND, start with max and end with min', () => {
    expect(effectiveSlots([slot(127, '08:00', '12:00')], [slot(127, '10:00', '14:00')])).toEqual([
      slot(127, '10:00', '12:00'),
    ]);
    expect(effectiveSlots([slot(31, '08:00', '12:00')], [slot(96, '10:00', '14:00')])).toEqual([]);
  });

  it('lets the only non-empty side rule', () => {
    const category = [slot(127, '08:00', '12:00')];
    expect(effectiveSlots(category, [])).toEqual(category);
    expect(effectiveSlots([], category)).toEqual(category);
    expect(effectiveSlots([], [])).toEqual([]);
  });

  it('intersects a night pair split across the day change', () => {
    const night = [slot(96, '20:00', '24:00'), slot(65, '00:00', '02:00')];
    const wider = [slot(127, '18:00', '24:00'), slot(127, '00:00', '03:00')];
    expect(effectiveSlots(night, wider)).toEqual([
      slot(65, '00:00', '02:00'),
      slot(96, '20:00', '24:00'),
    ]);
    expect(effectiveSlots(night, night)).toEqual([slot(65, '00:00', '02:00'), slot(96, '20:00', '24:00')]);
  });
});

describe('effectiveAvailabilityText', () => {
  it('is null when neither side restricts', () => {
    expect(effectiveAvailabilityText([], [])).toBeNull();
  });

  it('shows the effective window when both sides have slots', () => {
    expect(effectiveAvailabilityText([slot(127, '08:00', '12:00')], [slot(127, '10:00', '14:00')])).toBe(
      'Disponible de 10:00 a 12:00',
    );
  });

  it('shows the only side that restricts', () => {
    expect(effectiveAvailabilityText([], [slot(127, '08:00', '12:00')])).toBe('Disponible de 8:00 a 12:00');
    expect(effectiveAvailabilityText([slot(31, '08:00', '12:00')], [])).toBe('Disponible de Lun a Vie, 8:00 a 12:00');
  });

  it('explains an empty intersection', () => {
    expect(effectiveAvailabilityText([slot(127, '08:00', '10:00')], [slot(127, '12:00', '14:00')])).toBe(
      'No disponible por ahora',
    );
  });
});

describe('slotLimitMessage (D1)', () => {
  const pair = 'Este horario no entra: ocupa dos franjas y supera el máximo de horarios.';
  const full = 'No podés agregar más horarios: llegaste al máximo.';

  it('lets a simple slot with room through', () => {
    expect(slotLimitMessage({ crossesMidnight: false, remaining: 1 })).toBeNull();
    expect(slotLimitMessage({ crossesMidnight: false, remaining: 4 })).toBeNull();
  });

  it('explains that the night pair does not fit when a simple one would', () => {
    expect(slotLimitMessage({ crossesMidnight: true, remaining: 1 })).toBe(pair);
  });

  it('falls back to the full limit when not even a simple slot fits', () => {
    expect(slotLimitMessage({ crossesMidnight: true, remaining: 0 })).toBe(full);
    expect(slotLimitMessage({ crossesMidnight: false, remaining: 0 })).toBe(full);
  });

  it('does not limit when the owner has no cap', () => {
    expect(slotLimitMessage({ crossesMidnight: true })).toBeNull();
  });
});
