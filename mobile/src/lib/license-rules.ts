// Reglas puras de la licencia manual que administra root desde Comercios.

export type LicenseType = 'demo' | 'monthly';
export type LicenseStatus = 'none' | 'active' | 'expiring' | 'expired';

export type LicenseFields = {
  license_type?: LicenseType | null;
  license_expires_at?: string | null;
};

export const LICENSE_EXPIRING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const STATUS_LABEL: Record<LicenseStatus, string> = {
  none: 'Sin licencia',
  active: 'Vigente',
  expiring: 'Por vencer',
  expired: 'Vencida',
};

const TYPE_LABEL: Record<LicenseType, string> = {
  demo: 'Demo',
  monthly: 'Mensual',
};

const expiryTime = (tenant: LicenseFields): number | null => {
  if (!tenant.license_type || !tenant.license_expires_at) return null;
  const expiry = Date.parse(tenant.license_expires_at);
  return Number.isNaN(expiry) ? null : expiry;
};

/** `undefined`, `null` o una fecha inválida cuentan como sin licencia. */
export function licenseStatus(tenant: LicenseFields, now: Date = new Date()): LicenseStatus {
  const expiry = expiryTime(tenant);
  if (expiry === null) return 'none';
  const remaining = expiry - now.getTime();
  if (remaining <= 0) return 'expired';
  if (remaining <= LICENSE_EXPIRING_DAYS * DAY_MS) return 'expiring';
  return 'active';
}

export const licenseStatusLabel = (status: LicenseStatus): string => STATUS_LABEL[status];

export const licenseTypeLabel = (type: LicenseType | null | undefined): string =>
  type ? TYPE_LABEL[type] : 'Sin licencia';

const STATUS_RANK: Record<LicenseStatus, number> = { expired: 0, expiring: 1, active: 2, none: 3 };

/** Urgentes primero: vencidas, por vencer, activas y sin licencia; dentro de cada grupo, el vencimiento más cercano a `now`. */
export function sortTenantsByLicense<T extends LicenseFields>(tenants: readonly T[], now: Date = new Date()): T[] {
  const nowMs = now.getTime();
  return tenants
    .map((tenant, index) => ({ tenant, index, status: licenseStatus(tenant, now), expiry: expiryTime(tenant) }))
    .sort((a, b) => {
      const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      if (rank !== 0) return rank;
      if (a.expiry !== null && b.expiry !== null) {
        const distance = Math.abs(a.expiry - nowMs) - Math.abs(b.expiry - nowMs);
        if (distance !== 0) return distance;
      }
      return a.index - b.index;
    })
    .map(({ tenant }) => tenant);
}

/** Resumen para el encabezado: solo lo que requiere atención, omitido cuando no hay nada. */
export function licenseSummary(tenants: readonly LicenseFields[], now: Date = new Date()): string {
  let expiring = 0;
  let expired = 0;
  for (const tenant of tenants) {
    const status = licenseStatus(tenant, now);
    if (status === 'expiring') expiring += 1;
    else if (status === 'expired') expired += 1;
  }
  const parts: string[] = [];
  if (expiring > 0) parts.push(`${expiring} por vencer`);
  if (expired > 0) parts.push(`${expired} ${expired === 1 ? 'vencida' : 'vencidas'}`);
  return parts.join(' · ');
}

/** `YYYY-MM-DD` local -> instante ISO del final de ese día local (23:59:59.999). */
export function endOfLocalDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day, 23, 59, 59, 999).toISOString();
}
