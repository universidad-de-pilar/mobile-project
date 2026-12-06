import { PARTIAL_DATE, parseDateInput } from './date-field';
import { isValidCalendarDate } from '@/lib/price-rules';

describe('parseDateInput', () => {
  it('los tres campos vacíos son una fecha abierta', () => {
    expect(parseDateInput('', '', '')).toEqual({ value: null, empty: true, partial: false, invalid: false });
  });

  it('una fecha parcial es inválida, no abierta', () => {
    const expected = { value: PARTIAL_DATE, empty: false, partial: true, invalid: true };
    expect(parseDateInput('5', '', '')).toEqual(expected);
    expect(parseDateInput('5', '12', '')).toEqual(expected);
    expect(parseDateInput('5', '12', '202')).toEqual(expected);
    expect(parseDateInput('', '12', '2026')).toEqual(expected);
  });

  it('el marcador de parcial nunca es una fecha de calendario válida', () => {
    expect(isValidCalendarDate(PARTIAL_DATE)).toBe(false);
  });

  it('una fecha completa arma el ISO con ceros a la izquierda', () => {
    expect(parseDateInput('5', '1', '2026')).toEqual({
      value: '2026-01-05',
      empty: false,
      partial: false,
      invalid: false,
    });
    expect(parseDateInput('31', '12', '2026').value).toBe('2026-12-31');
  });

  it('una fecha completa imposible es inválida pero no parcial', () => {
    expect(parseDateInput('31', '2', '2026')).toEqual({
      value: '2026-02-31',
      empty: false,
      partial: false,
      invalid: true,
    });
    expect(parseDateInput('29', '2', '2024').invalid).toBe(false);
    expect(parseDateInput('29', '2', '2026').invalid).toBe(true);
  });
});
