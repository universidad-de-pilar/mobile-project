import { ApiError } from '@/lib/api';
import { isTenantSuspended } from '@/lib/tenant-rules';

const pad = (n: number) => String(n).padStart(2, '0');

// Mismas reglas que el registro del backend (create-user.dto.ts).
const RESET_PASSWORD = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

/** Contraseña temporal que el root le entrega al usuario, con su confirmación. */
export function validateResetPassword(
  password: string,
  confirmation: string,
): { password?: string; confirmation?: string } {
  if (!RESET_PASSWORD.test(password)) {
    return { password: 'Mínimo 8 caracteres con mayúscula, minúscula, número y carácter especial.' };
  }
  if (password !== confirmation) return { confirmation: 'Las contraseñas no coinciden.' };
  return {};
}

// Mismo tope que valida la API de métricas.
export const MAX_METRICS_RANGE_DAYS = 366;

/** Rango inválido para /metrics/platform; `undefined` cuando es aceptable. */
export function validateMetricsRange(from: string, to: string): string | undefined {
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (Number.isNaN(start) || Number.isNaN(end)) return 'Las fechas no son válidas.';
  if (start >= end) return 'La fecha de inicio debe ser anterior a la de fin.';
  if (end - start > MAX_METRICS_RANGE_DAYS * 86_400_000) return 'El rango no puede superar los 366 días.';
  return undefined;
}

const AUDIT_LABELS: Record<string, string> = {
  'tenant.create': 'Comercio creado',
  'tenant.update': 'Comercio actualizado',
  'tenant.suspend': 'Comercio suspendido',
  'tenant.reactivate': 'Comercio reactivado',
  'tenant.license': 'Licencia actualizada',
  'user.reset_password': 'Contraseña restablecida',
  support_session_started: 'Ingreso por soporte',
};

/** Acción legible; las del interceptor son `<MÉTODO> <ruta>` y se muestran tal cual. */
export const auditActionLabel = (action: string) => AUDIT_LABELS[action] ?? action;

const ROLE_LABELS: Record<string, string> = { root: 'Root', owner: 'Dueño', employee: 'Empleado' };

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;

/** Fecha y hora local en formato corto; `—` sin dato. */
export function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Salud del comercio en palabras: `null` es "nunca pidió". */
export function daysSinceLabel(days: number | null): string {
  if (days === null) return 'Sin pedidos';
  if (!Number.isFinite(days) || days < 0) return '—';
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  return `Hace ${days} días`;
}

export function platformErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (isTenantSuspended(error)) return 'El comercio está suspendido. Reactivalo y volvé a intentar.';
    if (error.code === 'USER_NOT_FOUND') return 'El usuario ya no existe.';
    if (error.code === 'TENANT_NOT_FOUND') return 'El comercio ya no existe.';
    if (error.code === 'LICENSE_ALREADY_ASSIGNED') return 'Este comercio ya tiene una licencia. Podés extenderla o registrar un mes pagado.';
    if (error.code === 'LICENSE_NOT_ASSIGNED') return 'Este comercio todavía no tiene licencia. Iniciá una demo o registrá un mes pagado.';
    if (error.code === 'INVALID_RANGE') return 'El rango de fechas no es válido.';
    if (error.code?.includes('ROOT')) return 'No se puede restablecer la contraseña de una cuenta root.';
    if (error.status === 403) return 'Solo el administrador de la plataforma puede hacer esto.';
    if (error.status === 422) return 'Los datos enviados no son válidos.';
    if (error.status === 404) return 'No encontramos lo que buscabas.';
    if (error.status === 0) return 'No se pudo conectar con el servidor.';
  }
  return 'No se pudo completar la operación.';
}
