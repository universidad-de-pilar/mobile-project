import type { LicenseType } from "src/tenants/domain/license";

export const PLATFORM_REPOSITORY = Symbol('PLATFORM_REPOSITORY');

// Rango de instantes ISO ya validado; el panel de plataforma no agrupa por zona horaria.
export interface PlatformRange {
    from: string;
    to: string;
}

export interface TenantSummaryStore {
    store_id: string;
    name: string;
    slug: string;
    address: string | null;
    phone: string | null;
    whatsapp_number: string | null;
    is_active: boolean;
    screens_count: number;
}

export interface TenantSummaryMember {
    user_id: string;
    email: string;
    first_name: string;
    last_name: string;
    role: string;
    is_active: boolean;
}

export interface TenantSummary {
    tenant_id: string;
    name: string;
    slug: string;
    is_active: boolean;
    license_type: LicenseType | null;
    license_expires_at: Date | null;
    created_at: Date;
    stores: TenantSummaryStore[];
    members: TenantSummaryMember[];
    last_order_at: Date | null;
}

export interface PlatformUserTenant {
    tenant_id: string;
    name: string;
    slug: string;
    role: string;
    is_active: boolean;
}

export interface PlatformUser {
    user_id: string;
    email: string;
    first_name: string;
    last_name: string;
    is_active: boolean;
    is_root: boolean;
    tenants: PlatformUserTenant[];
}

export interface PlatformSummary {
    active_tenants: number;
    suspended_tenants: number;
    total_stores: number;
    orders: number;
    revenue: string;
    avg_ticket: string | null;
}

export interface PlatformTenantMetrics {
    tenant_id: string;
    name: string;
    slug: string;
    is_active: boolean;
    stores: number;
    orders: number;
    revenue: string;
    last_order_at: Date | null;
}

export interface PlatformMetrics {
    summary: PlatformSummary;
    tenants: PlatformTenantMetrics[];
}

export interface IPlatformRepository {
    tenantSummary(tenantId: string): Promise<TenantSummary | null>;
    listUsers(): Promise<PlatformUser[]>;
    metrics(range: PlatformRange): Promise<PlatformMetrics>;
}
