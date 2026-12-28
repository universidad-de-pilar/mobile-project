import { ConflictException } from '@nestjs/common';
import { nextTenantLicense, type TenantLicense } from 'src/tenants/domain/license';

const none: TenantLicense = { license_type: null, license_expires_at: null };
const now = new Date('2026-01-10T12:00:00.000Z');

describe('nextTenantLicense', () => {
  it('demo: asigna demo desde ahora cuando no hay licencia', () => {
    expect(nextTenantLicense(none, { action: 'demo', days: 14 }, now)).toEqual({
      license_type: 'demo',
      license_expires_at: new Date('2026-01-24T12:00:00.000Z'),
    });
  });

  it.each([
    ['demo', { license_type: 'demo' as const, license_expires_at: new Date('2026-02-01T00:00:00.000Z') }],
    ['monthly', { license_type: 'monthly' as const, license_expires_at: new Date('2026-02-01T00:00:00.000Z') }],
    ['vencida', { license_type: 'demo' as const, license_expires_at: new Date('2026-01-01T00:00:00.000Z') }],
  ])('demo: 409 LICENSE_ALREADY_ASSIGNED con licencia %s', (_label, current) => {
    const error = (() => {
      try {
        nextTenantLicense(current, { action: 'demo', days: 14 }, now);
      } catch (e) {
        return e;
      }
    })() as ConflictException;

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ statusCode: 409, code: 'LICENSE_ALREADY_ASSIGNED' });
  });

  it('extend: con licencia vigente suma los dias al vencimiento actual', () => {
    const current: TenantLicense = { license_type: 'demo', license_expires_at: new Date('2026-01-20T09:00:00.000Z') };

    expect(nextTenantLicense(current, { action: 'extend', days: 5 }, now)).toEqual({
      license_type: 'demo',
      license_expires_at: new Date('2026-01-25T09:00:00.000Z'),
    });
  });

  it('extend: con licencia vencida parte de ahora y conserva el tipo', () => {
    const current: TenantLicense = { license_type: 'monthly', license_expires_at: new Date('2026-01-05T09:00:00.000Z') };

    expect(nextTenantLicense(current, { action: 'extend', days: 5 }, now)).toEqual({
      license_type: 'monthly',
      license_expires_at: new Date('2026-01-15T12:00:00.000Z'),
    });
  });

  it('extend: 409 LICENSE_NOT_ASSIGNED sin licencia', () => {
    const error = (() => {
      try {
        nextTenantLicense(none, { action: 'extend', days: 5 }, now);
      } catch (e) {
        return e;
      }
    })() as ConflictException;

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ statusCode: 409, code: 'LICENSE_NOT_ASSIGNED' });
  });

  it('month: sin licencia registra monthly desde ahora', () => {
    expect(nextTenantLicense(none, { action: 'month' }, now)).toEqual({
      license_type: 'monthly',
      license_expires_at: new Date('2026-02-10T12:00:00.000Z'),
    });
  });

  it('month: pasa de demo a monthly conservando los dias restantes', () => {
    const current: TenantLicense = { license_type: 'demo', license_expires_at: new Date('2026-01-20T12:00:00.000Z') };

    expect(nextTenantLicense(current, { action: 'month' }, now)).toEqual({
      license_type: 'monthly',
      license_expires_at: new Date('2026-02-20T12:00:00.000Z'),
    });
  });

  it('month: con licencia vencida parte de ahora', () => {
    const current: TenantLicense = { license_type: 'demo', license_expires_at: new Date('2026-01-05T12:00:00.000Z') };

    expect(nextTenantLicense(current, { action: 'month' }, now)).toEqual({
      license_type: 'monthly',
      license_expires_at: new Date('2026-02-10T12:00:00.000Z'),
    });
  });

  it.each([
    ['2026-01-31T15:30:00.000Z', '2026-02-28T15:30:00.000Z'],
    ['2026-03-31T08:00:00.000Z', '2026-04-30T08:00:00.000Z'],
    ['2026-12-31T23:59:59.999Z', '2027-01-31T23:59:59.999Z'],
    // Fin del dia en Argentina: 30/01 -> 28/02, 28/02 -> 28/03 y 30/11 -> 30/12.
    ['2026-01-31T02:59:59.999Z', '2026-03-01T02:59:59.999Z'],
    ['2026-03-01T02:59:59.999Z', '2026-03-29T02:59:59.999Z'],
    ['2026-12-01T02:59:59.999Z', '2026-12-31T02:59:59.999Z'],
  ])('month: recorta al fin de mes %s -> %s', (start, expected) => {
    const current: TenantLicense = { license_type: 'monthly', license_expires_at: new Date(start) };

    expect(nextTenantLicense(current, { action: 'month' }, now)).toEqual({
      license_type: 'monthly',
      license_expires_at: new Date(expected),
    });
  });

  it('month: recorta el 31 de enero al 29 de febrero en anio bisiesto', () => {
    const leapNow = new Date('2024-01-31T15:30:00.000Z');

    expect(nextTenantLicense(none, { action: 'month' }, leapNow)).toEqual({
      license_type: 'monthly',
      license_expires_at: new Date('2024-02-29T15:30:00.000Z'),
    });
  });

  it('set_date: conserva el tipo y acepta una fecha pasada', () => {
    const current: TenantLicense = { license_type: 'demo', license_expires_at: new Date('2026-02-01T12:00:00.000Z') };
    const past = new Date('2025-12-01T03:00:00.000Z');

    expect(nextTenantLicense(current, { action: 'set_date', expires_at: past }, now)).toEqual({
      license_type: 'demo',
      license_expires_at: past,
    });
  });

  it('set_date: cambia la fecha de monthly en el futuro', () => {
    const current: TenantLicense = { license_type: 'monthly', license_expires_at: new Date('2026-02-01T12:00:00.000Z') };
    const next = new Date('2026-03-01T02:59:59.999Z');

    expect(nextTenantLicense(current, { action: 'set_date', expires_at: next }, now)).toEqual({
      license_type: 'monthly',
      license_expires_at: next,
    });
  });

  it('set_date: 409 LICENSE_NOT_ASSIGNED sin licencia', () => {
    const error = (() => {
      try {
        nextTenantLicense(none, { action: 'set_date', expires_at: now }, now);
      } catch (e) {
        return e;
      }
    })() as ConflictException;

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ statusCode: 409, code: 'LICENSE_NOT_ASSIGNED' });
  });
});
