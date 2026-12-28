import { licenseAlreadyAssigned, licenseNotAssigned } from './tenant.errors';

export const LICENSE_TYPES = ['demo', 'monthly'] as const;
export type LicenseType = (typeof LICENSE_TYPES)[number];

export const LICENSE_ACTIONS = ['demo', 'extend', 'month', 'set_date'] as const;
export type LicenseActionType = (typeof LICENSE_ACTIONS)[number];

export interface TenantLicense {
    license_type: LicenseType | null;
    license_expires_at: Date | null;
}

export type LicenseChange =
    | { action: 'demo'; days: number }
    | { action: 'extend'; days: number }
    | { action: 'month' }
    | { action: 'set_date'; expires_at: Date };

const DAY_MS = 24 * 60 * 60 * 1000;

const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

// Argentina es UTC-3 fijo, sin horario de verano.
const ARGENTINA_OFFSET_MS = 3 * 60 * 60 * 1000;

// Un mes calendario en hora argentina: un vencimiento a las 23:59 locales ya es el dia siguiente en UTC.
// Si el dia no existe en el mes destino se recorta al ultimo dia.
function addMonthClamped(instant: Date): Date {
    const date = new Date(instant.getTime() - ARGENTINA_OFFSET_MS);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const targetYear = year + Math.floor(month / 12);
    const targetMonth = ((month % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
    return new Date(Date.UTC(
        targetYear,
        targetMonth,
        Math.min(date.getUTCDate(), lastDay),
        date.getUTCHours(),
        date.getUTCMinutes(),
        date.getUTCSeconds(),
        date.getUTCMilliseconds(),
    ) + ARGENTINA_OFFSET_MS);
}

const hasLicense = (current: TenantLicense) => current.license_type !== null || current.license_expires_at !== null;

// La licencia vencida sigue existiendo: extender o pagar un mes parte de ahora, no de la fecha vieja.
function renewalBase(current: TenantLicense, now: Date): Date {
    const expiry = current.license_expires_at;
    return expiry && expiry.getTime() > now.getTime() ? expiry : now;
}

export function nextTenantLicense(current: TenantLicense, change: LicenseChange, now: Date): TenantLicense {
    switch (change.action) {
        case 'demo':
            if (hasLicense(current)) throw licenseAlreadyAssigned();
            return { license_type: 'demo', license_expires_at: addDays(now, change.days) };
        case 'extend':
            if (!hasLicense(current)) throw licenseNotAssigned();
            return {
                license_type: current.license_type,
                license_expires_at: addDays(renewalBase(current, now), change.days),
            };
        case 'month':
            return {
                license_type: 'monthly',
                license_expires_at: addMonthClamped(hasLicense(current) ? renewalBase(current, now) : now),
            };
        case 'set_date':
            if (!hasLicense(current)) throw licenseNotAssigned();
            return { license_type: current.license_type, license_expires_at: change.expires_at };
    }
}
