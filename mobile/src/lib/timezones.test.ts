import { DEFAULT_TIME_ZONE, timeZoneLabel, timeZoneOptions, TIME_ZONES } from './timezones';

describe('curated time zones', () => {
  it('lists unique, valid IANA zones', () => {
    const ids = TIME_ZONES.map((option) => option.tz);
    expect(new Set(ids).size).toBe(ids.length);
    for (const tz of ids) expect(() => new Intl.DateTimeFormat('en-US', { timeZone: tz })).not.toThrow();
  });

  it('includes the default zone used when the store cannot be read', () => {
    expect(DEFAULT_TIME_ZONE).toBe('America/Argentina/Buenos_Aires');
    expect(TIME_ZONES.some((option) => option.tz === DEFAULT_TIME_ZONE)).toBe(true);
  });

  it('labels a known zone and falls back to the identifier', () => {
    expect(timeZoneLabel('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
    expect(timeZoneLabel('Europe/Madrid')).toBe('Europe/Madrid');
  });
});

describe('timeZoneOptions', () => {
  const ids = (device?: string, current?: string) => timeZoneOptions(device, current).map((option) => option.id);

  it('contains every curated zone', () => {
    expect(ids()).toHaveLength(TIME_ZONES.length);
  });

  it('adds the device and current zones once, marked in the label', () => {
    const options = timeZoneOptions('Europe/Madrid', 'Europe/Madrid');
    expect(options.filter((option) => option.id === 'Europe/Madrid')).toEqual([
      { id: 'Europe/Madrid', label: 'Europe/Madrid (actual)' },
    ]);
    expect(ids('America/Lima', undefined).filter((id) => id === 'America/Lima')).toHaveLength(1);
  });

  it('keeps the curated label for known zones', () => {
    const options = timeZoneOptions('America/Argentina/Buenos_Aires');
    expect(options.find((option) => option.id === 'America/Argentina/Buenos_Aires')?.label).toBe('Buenos Aires');
  });
});
