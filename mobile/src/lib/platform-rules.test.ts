import { ApiError } from '@/lib/api';
import {
  MAX_METRICS_RANGE_DAYS,
  auditActionLabel,
  daysSinceLabel,
  formatDateTime,
  platformErrorMessage,
  roleLabel,
  validateMetricsRange,
  validateResetPassword,
} from '@/lib/platform-rules';

describe('validateResetPassword', () => {
  it('accepts a password with the same rules as the registration', () => {
    expect(validateResetPassword('Temporal1!', 'Temporal1!')).toEqual({});
  });

  it('rejects weak passwords', () => {
    for (const weak of ['corta', 'sinmayuscula1!', 'SINMINUSCULA1!', 'SinNumero!', 'SinEspecial1']) {
      expect(validateResetPassword(weak, weak)).toHaveProperty('password');
    }
  });

  it('asks for the confirmation to match', () => {
    expect(validateResetPassword('Temporal1!', 'Temporal2!')).toEqual({ confirmation: 'Las contraseñas no coinciden.' });
  });
});

describe('validateMetricsRange', () => {
  const from = '2026-11-01T03:00:00.000Z';
  const to = '2026-11-29T03:00:00.000Z';

  it('accepts a valid range', () => {
    expect(validateMetricsRange(from, to)).toBeUndefined();
  });

  it('rejects unparseable dates', () => {
    expect(validateMetricsRange('ayer', to)).toBe('Las fechas no son válidas.');
    expect(validateMetricsRange(from, '')).toBe('Las fechas no son válidas.');
  });

  it('rejects an empty or reversed range', () => {
    expect(validateMetricsRange(from, from)).toBe('La fecha de inicio debe ser anterior a la de fin.');
    expect(validateMetricsRange(to, from)).toBe('La fecha de inicio debe ser anterior a la de fin.');
  });

  it('rejects a range over a year', () => {
    const start = new Date(from).getTime();
    const plusDays = (days: number) => new Date(start + days * 86_400_000).toISOString();
    expect(validateMetricsRange(from, plusDays(MAX_METRICS_RANGE_DAYS))).toBeUndefined();
    expect(validateMetricsRange(from, plusDays(MAX_METRICS_RANGE_DAYS + 1))).toBe(
      'El rango no puede superar los 366 días.',
    );
  });
});

describe('auditActionLabel', () => {
  it('translates the platform actions', () => {
    expect(auditActionLabel('tenant.suspend')).toBe('Comercio suspendido');
    expect(auditActionLabel('tenant.license')).toBe('Licencia actualizada');
    expect(auditActionLabel('support_session_started')).toBe('Ingreso por soporte');
    expect(auditActionLabel('user.reset_password')).toBe('Contraseña restablecida');
  });

  it('keeps the interceptor actions as method and path', () => {
    expect(auditActionLabel('PATCH /products/12')).toBe('PATCH /products/12');
  });
});

describe('roleLabel', () => {
  it('translates the known roles', () => {
    expect(roleLabel('owner')).toBe('Dueño');
    expect(roleLabel('employee')).toBe('Empleado');
  });

  it('shows unknown roles as they come', () => {
    expect(roleLabel('auditor')).toBe('auditor');
  });
});

describe('formatDateTime', () => {
  it('formats the local date and time', () => {
    expect(formatDateTime(new Date(2026, 10, 29, 9, 5).toISOString())).toBe('29/11/2026 09:05');
  });

  it('shows a dash without a date', () => {
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('no es una fecha')).toBe('—');
  });
});

describe('daysSinceLabel', () => {
  it('describes the last order in words', () => {
    expect(daysSinceLabel(null)).toBe('Sin pedidos');
    expect(daysSinceLabel(0)).toBe('Hoy');
    expect(daysSinceLabel(1)).toBe('Ayer');
    expect(daysSinceLabel(12)).toBe('Hace 12 días');
  });

  it('shows a dash for a negative value', () => {
    expect(daysSinceLabel(-1)).toBe('—');
  });
});

describe('platformErrorMessage', () => {
  it('explains a suspended tenant', () => {
    expect(platformErrorMessage(new ApiError(503, 'TENANT_SUSPENDED', 'suspendido'))).toContain('suspendido');
  });

  it('maps the domain errors', () => {
    expect(platformErrorMessage(new ApiError(404, 'USER_NOT_FOUND', 'x'))).toBe('El usuario ya no existe.');
    expect(platformErrorMessage(new ApiError(404, 'TENANT_NOT_FOUND', 'x'))).toBe('El comercio ya no existe.');
    expect(platformErrorMessage(new ApiError(409, 'LICENSE_ALREADY_ASSIGNED', 'x'))).toContain('ya tiene una licencia');
    expect(platformErrorMessage(new ApiError(409, 'LICENSE_NOT_ASSIGNED', 'x'))).toContain('todavía no tiene licencia');
    expect(platformErrorMessage(new ApiError(400, 'INVALID_RANGE', 'x'))).toBe('El rango de fechas no es válido.');
  });

  it('rejects resetting a root password', () => {
    expect(platformErrorMessage(new ApiError(422, 'CANNOT_RESET_ROOT', 'x'))).toContain('cuenta root');
    expect(platformErrorMessage(new ApiError(403, 'ROOT_PASSWORD_PROTECTED', 'x'))).toContain('cuenta root');
  });

  it('maps permissions, validation and connection errors', () => {
    expect(platformErrorMessage(new ApiError(403, null, 'x'))).toBe(
      'Solo el administrador de la plataforma puede hacer esto.',
    );
    expect(platformErrorMessage(new ApiError(422, null, 'x'))).toBe('Los datos enviados no son válidos.');
    expect(platformErrorMessage(new ApiError(0, null, 'x'))).toBe('No se pudo conectar con el servidor.');
  });

  it('falls back for anything else', () => {
    expect(platformErrorMessage(new Error('boom'))).toBe('No se pudo completar la operación.');
  });
});
