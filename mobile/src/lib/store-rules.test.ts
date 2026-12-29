import { ApiError } from './api';
import { formatWhatsapp, parseWhatsapp, storeErrorMessage, storeSettingsDirty } from './store-rules';

describe('parseWhatsapp', () => {
  it('normalizes a formatted number to E.164', () => {
    expect(parseWhatsapp('+54 9 11 5555-0142')).toEqual({ value: '+5491155550142' });
    expect(parseWhatsapp(' +54 (9) 11.5555-0142 ')).toEqual({ value: '+5491155550142' });
  });
  it('turns empty into null', () => {
    expect(parseWhatsapp('  ')).toEqual({ value: null });
  });
  it('rejects missing plus, letters, too short and leading zero', () => {
    for (const bad of ['5491155550142', '+54 9 abc', '+54 11', '+0 1234 5678']) {
      expect(parseWhatsapp(bad).error).toBe('Ingresá el número con código de país, por ejemplo +54 9 11 5555-0142.');
    }
  });
});

describe('formatWhatsapp', () => {
  it('groups Argentine mobile numbers and leaves others as they are', () => {
    expect(formatWhatsapp('+5491155550142')).toBe('+54 9 11 5555-0142');
    expect(formatWhatsapp('+14155550123')).toBe('+14155550123');
    expect(formatWhatsapp(null)).toBe('');
  });
});

describe('storeErrorMessage', () => {
  it('maps permission, connection, validation and unknown errors', () => {
    expect(storeErrorMessage(new ApiError(403, null, 'x'))).toBe('No tenés permiso para editar el local.');
    expect(storeErrorMessage(new ApiError(0, null, 'x'))).toBe('No se pudo conectar con el servidor.');
    expect(storeErrorMessage(new ApiError(400, null, 'name must be shorter'))).toBe('Revisá los datos ingresados.');
    expect(storeErrorMessage(new Error('x'))).toBe('No se pudieron guardar los cambios.');
  });

  it('names an invalid time zone', () => {
    expect(storeErrorMessage(new ApiError(400, 'INVALID_TIME_ZONE', 'x'))).toBe('Esa zona horaria no es válida.');
  });

  it('maps delivery and opening-hours errors', () => {
    expect(storeErrorMessage(new ApiError(409, 'AT_LEAST_ONE_DELIVERY_MODE', 'x'))).toBe(
      'El local tiene que ofrecer al menos un modo de entrega.',
    );
    expect(storeErrorMessage(new ApiError(422, 'INVALID_SLOT', 'x'))).toBe(
      'El fin de cada horario debe ser posterior al inicio.',
    );
    expect(storeErrorMessage(new ApiError(422, 'SLOT_OVERLAP', 'x'))).toBe(
      'Hay horarios de atención que se superponen.',
    );
  });
});

describe('storeSettingsDirty', () => {
  const store = { name: 'Palermo', whatsapp_number: '+5491155550142', timezone: 'America/Argentina/Buenos_Aires' };
  const form = { name: 'Palermo', whatsapp: '+54 9 11 5555-0142', timezone: 'America/Argentina/Buenos_Aires' };

  it('is clean with the saved values, spaces in the name or the same number in another format', () => {
    expect(storeSettingsDirty(form, store)).toBe(false);
    expect(storeSettingsDirty({ ...form, name: '  Palermo ' }, store)).toBe(false);
    expect(storeSettingsDirty({ ...form, whatsapp: '+5491155550142' }, store)).toBe(false);
  });

  it('counts an invalid WhatsApp as a change', () => {
    expect(storeSettingsDirty({ ...form, whatsapp: '11 5555' }, store)).toBe(true);
  });

  it('detects a changed timezone and a missing saved one', () => {
    expect(storeSettingsDirty({ ...form, timezone: 'America/Montevideo' }, store)).toBe(true);
    expect(storeSettingsDirty({ ...form, timezone: '' }, { ...store, timezone: null })).toBe(false);
  });
});