import { parseSoundPref, serializeSoundPref, soundButtonLabel } from './sound-rules';

describe('sound rules', () => {
  it('stores and reads the web preference, defaulting to on', () => {
    expect(parseSoundPref(null)).toBe('on');
    expect(parseSoundPref(undefined)).toBe('on');
    expect(parseSoundPref('raro')).toBe('on');
    expect(parseSoundPref('on')).toBe('on');
    expect(parseSoundPref('off')).toBe('off');
    expect(serializeSoundPref(true)).toBe('on');
    expect(serializeSoundPref(false)).toBe('off');
  });

  it('labels the three toggle states', () => {
    expect(soundButtonLabel('on')).toBe('Sonido activado');
    expect(soundButtonLabel('off')).toBe('Sonido apagado');
    expect(soundButtonLabel('blocked')).toBe('Activar sonido');
  });
});
