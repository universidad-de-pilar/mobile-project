import {
  endOfLocalDay,
  licenseStatus,
  licenseStatusLabel,
  licenseSummary,
  licenseTypeLabel,
  sortTenantsByLicense,
  type LicenseFields,
} from './license-rules';

const now = new Date('2026-01-10T12:00:00.000Z');
type Row = LicenseFields & { id: string; is_active?: boolean };
const expiry = (iso: string) => ({ license_type: 'demo' as const, license_expires_at: iso });
const row = (id: string, iso: string, extra: Partial<Row> = {}): Row => ({ id, ...expiry(iso), ...extra });
const noLicense = (id: string): Row => ({ id, license_type: null, license_expires_at: null });

describe('licenseStatus', () => {
  it('sin campos o con campos nulos es none', () => {
    expect(licenseStatus({}, now)).toBe('none');
    expect(licenseStatus({ license_type: null, license_expires_at: null }, now)).toBe('none');
    expect(licenseStatus({ license_type: 'demo', license_expires_at: null }, now)).toBe('none');
    expect(licenseStatus({ license_type: 'monthly' }, now)).toBe('none');
  });

  it('una fecha inválida cuenta como none', () => {
    expect(licenseStatus({ license_type: 'demo', license_expires_at: 'no es fecha' }, now)).toBe('none');
  });

  it('exactamente ahora ya está vencida', () => {
    expect(licenseStatus(expiry(now.toISOString()), now)).toBe('expired');
  });

  it('un instante antes de ahora está vencida', () => {
    expect(licenseStatus(expiry('2026-01-10T11:59:59.999Z'), now)).toBe('expired');
  });

  it('un instante después de ahora está por vencer', () => {
    expect(licenseStatus(expiry('2026-01-10T12:00:00.001Z'), now)).toBe('expiring');
  });

  it('exactamente 7 días después está por vencer', () => {
    expect(licenseStatus(expiry('2026-01-17T12:00:00.000Z'), now)).toBe('expiring');
  });

  it('7 días y 1 ms después ya está activa', () => {
    expect(licenseStatus(expiry('2026-01-17T12:00:00.001Z'), now)).toBe('active');
  });

  it('más de 7 días después está activa', () => {
    expect(licenseStatus({ license_type: 'monthly', license_expires_at: '2026-03-01T00:00:00.000Z' }, now)).toBe('active');
  });
});

describe('etiquetas', () => {
  it('traduce los estados', () => {
    expect(licenseStatusLabel('active')).toBe('Vigente');
    expect(licenseStatusLabel('expiring')).toBe('Por vencer');
    expect(licenseStatusLabel('expired')).toBe('Vencida');
    expect(licenseStatusLabel('none')).toBe('Sin licencia');
  });

  it('traduce los tipos y tolera la ausencia', () => {
    expect(licenseTypeLabel('demo')).toBe('Demo');
    expect(licenseTypeLabel('monthly')).toBe('Mensual');
    expect(licenseTypeLabel(null)).toBe('Sin licencia');
    expect(licenseTypeLabel(undefined)).toBe('Sin licencia');
  });
});

describe('sortTenantsByLicense', () => {
  const tenants = [
    noLicense('none-a'),
    row('active-lejos', '2026-04-01T12:00:00.000Z'),
    row('expired-vieja', '2025-12-01T12:00:00.000Z'),
    row('expiring-lejos', '2026-01-17T12:00:00.000Z'),
    row('expired-reciente', '2026-01-09T12:00:00.000Z'),
    row('active-cerca', '2026-01-25T12:00:00.000Z'),
    row('expiring-cerca', '2026-01-12T12:00:00.000Z'),
    noLicense('none-b'),
  ];

  it('ordena vencidas, por vencer, activas y sin licencia, con el vencimiento más cercano primero', () => {
    expect(sortTenantsByLicense(tenants, now).map((t) => t.id)).toEqual([
      'expired-reciente',
      'expired-vieja',
      'expiring-cerca',
      'expiring-lejos',
      'active-cerca',
      'active-lejos',
      'none-a',
      'none-b',
    ]);
  });

  it('no muta el arreglo original y mantiene estables los empates', () => {
    const tied = [
      row('a', '2026-01-20T12:00:00.000Z'),
      row('b', '2026-01-20T12:00:00.000Z'),
      row('c', '2026-01-20T12:00:00.000Z'),
    ];
    const original = tied.map((t) => t.id);

    expect(sortTenantsByLicense(tied, now).map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(tied.map((t) => t.id)).toEqual(original);
  });

  it('no cambia el orden por is_active', () => {
    const rows = [
      row('suspendido', '2026-02-01T12:00:00.000Z', { is_active: false }),
      row('activo', '2026-02-01T12:00:00.000Z', { is_active: true }),
    ];

    expect(sortTenantsByLicense(rows, now).map((t) => t.id)).toEqual(['suspendido', 'activo']);
    expect(sortTenantsByLicense([...rows].reverse(), now).map((t) => t.id)).toEqual(['activo', 'suspendido']);
  });
});

describe('licenseSummary', () => {
  it('se omite cuando no hay vencidas ni por vencer', () => {
    expect(licenseSummary([], now)).toBe('');
    expect(licenseSummary([noLicense('a'), row('b', '2026-03-01T12:00:00.000Z')], now)).toBe('');
  });

  it('usa singular y plural correctos', () => {
    expect(licenseSummary([row('a', '2026-01-12T12:00:00.000Z')], now)).toBe('1 por vencer');
    expect(licenseSummary([row('a', '2026-01-09T12:00:00.000Z')], now)).toBe('1 vencida');
    expect(licenseSummary([row('a', '2026-01-05T12:00:00.000Z')], now)).toBe('1 vencida');
  });

  it('combina por vencer y vencidas en ese orden', () => {
    const rows = [
      row('a', '2026-01-12T12:00:00.000Z'),
      row('b', '2026-01-16T12:00:00.000Z'),
      row('c', '2026-01-09T12:00:00.000Z'),
    ];

    expect(licenseSummary(rows, now)).toBe('2 por vencer · 1 vencida');
    expect(licenseSummary([...rows, row('d', '2026-01-01T12:00:00.000Z')], now)).toBe(
      '2 por vencer · 2 vencidas',
    );
  });
});

describe('endOfLocalDay', () => {
  it('devuelve el final del día local como ISO', () => {
    expect(endOfLocalDay('2026-01-15')).toBe(new Date(2026, 0, 15, 23, 59, 59, 999).toISOString());
  });
});
