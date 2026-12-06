import { isAvailableNow } from 'src/shared/domain/availability';

const MON = 1, TUE = 2, SAT = 32, SUN = 64;
const BA = 'America/Argentina/Buenos_Aires';
// Instantes expresados en hora local del local con su offset (BA = UTC-3).
const at = (local: string) => new Date(local);

describe('isAvailableNow (interseccion is_available x categoria x producto)', () => {
  const mondayNoon = at('2026-12-07T12:00:00-03:00');

  it('is_available=false manda aunque haya franjas', () => {
    expect(isAvailableNow({ is_available: false, categorySlots: [], productSlots: [] }, mondayNoon, BA)).toBe(false);
  });

  it('sin franjas es siempre disponible', () => {
    expect(isAvailableNow({ is_available: true, categorySlots: [], productSlots: [] }, mondayNoon, BA)).toBe(true);
  });

  it('la categoria restringe cuando tiene franjas', () => {
    const categorySlots = [{ days: MON, start: '08:00', end: '12:00' }];
    expect(isAvailableNow({ is_available: true, categorySlots, productSlots: [] }, at('2026-12-07T11:30:00-03:00'), BA)).toBe(true);
    expect(isAvailableNow({ is_available: true, categorySlots, productSlots: [] }, at('2026-12-07T12:00:00-03:00'), BA)).toBe(false);
  });

  it('interseccion: producto y categoria deben contener el instante', () => {
    const categorySlots = [{ days: MON, start: '08:00', end: '12:00' }];
    const productSlots = [{ days: MON, start: '10:00', end: '11:00' }];
    const input = { is_available: true, categorySlots, productSlots };

    expect(isAvailableNow(input, at('2026-12-07T10:30:00-03:00'), BA)).toBe(true);
    expect(isAvailableNow(input, at('2026-12-07T11:30:00-03:00'), BA)).toBe(false); // fuera del producto
    expect(isAvailableNow(input, at('2026-12-07T09:00:00-03:00'), BA)).toBe(false); // fuera de la categoria
  });

  it('bordes [start,end) por minuto', () => {
    const productSlots = [{ days: MON, start: '08:00', end: '12:00' }];
    const input = { is_available: true, categorySlots: [], productSlots };

    expect(isAvailableNow(input, at('2026-12-07T08:00:00-03:00'), BA)).toBe(true);
    expect(isAvailableNow(input, at('2026-12-07T07:59:00-03:00'), BA)).toBe(false);
    expect(isAvailableNow(input, at('2026-12-07T11:59:00-03:00'), BA)).toBe(true);
    expect(isAvailableNow(input, at('2026-12-07T12:00:00-03:00'), BA)).toBe(false);
  });

  it('no aplica una franja de lunes al martes de madrugada (cambio de dia)', () => {
    const productSlots = [{ days: MON, start: '23:00', end: '24:00' }];
    const input = { is_available: true, categorySlots: [], productSlots };

    expect(isAvailableNow(input, at('2026-12-07T23:30:00-03:00'), BA)).toBe(true);
    expect(isAvailableNow(input, at('2026-12-08T00:30:00-03:00'), BA)).toBe(false);
  });

  it('franja nocturna en dos tramos con dias rotados (sab+dom 20-24 y dom+lun 00-02)', () => {
    const slots = [
      { days: SAT | SUN, start: '20:00', end: '24:00' },
      { days: SUN | MON, start: '00:00', end: '02:00' },
    ];
    const input = { is_available: true, categorySlots: [], productSlots: slots };

    expect(isAvailableNow(input, at('2026-12-12T21:00:00-03:00'), BA)).toBe(true);  // sabado noche
    expect(isAvailableNow(input, at('2026-12-13T01:00:00-03:00'), BA)).toBe(true);  // domingo madrugada
    expect(isAvailableNow(input, at('2026-12-13T21:00:00-03:00'), BA)).toBe(true);  // domingo noche
    expect(isAvailableNow(input, at('2026-12-14T01:00:00-03:00'), BA)).toBe(true);  // lunes madrugada
    expect(isAvailableNow(input, at('2026-12-14T03:00:00-03:00'), BA)).toBe(false); // lunes fuera
    expect(isAvailableNow(input, at('2026-12-12T10:00:00-03:00'), BA)).toBe(false); // sabado mediodia
  });

  it('una franja 20:00-24:00 cubre 23:59 y no 00:00 del dia siguiente', () => {
    const productSlots = [{ days: MON, start: '20:00', end: '24:00' }];
    const input = { is_available: true, categorySlots: [], productSlots };

    expect(isAvailableNow(input, at('2026-12-07T23:59:00-03:00'), BA)).toBe(true);
    expect(isAvailableNow(input, at('2026-12-08T00:00:00-03:00'), BA)).toBe(false);
  });

  it('depende de la zona: el mismo instante cae distinto en otra zona IANA', () => {
    // 02:00Z es 23:00 del lunes en BA (UTC-3) y 16:00 del martes en Kiritimati (UTC+14).
    const instant = new Date('2026-12-08T02:00:00Z');
    const productSlots = [{ days: MON, start: '22:00', end: '23:59' }];
    const input = { is_available: true, categorySlots: [], productSlots };

    expect(isAvailableNow(input, instant, BA)).toBe(true);
    expect(isAvailableNow(input, instant, 'Pacific/Kiritimati')).toBe(false);
  });
});
