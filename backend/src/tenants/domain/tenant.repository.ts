import { Tenant } from "./tenant.entity";
import type { LicenseType, TenantLicense } from "./license";
import type { StoreRow } from "src/stores/domain/store.repository";
import type { SqlExecutor } from "src/db/unit-of-work";
import type { AvailabilitySlot } from "src/shared/domain/schedule";

export interface ActiveStorePublic {
    store_id: string;
    name: string;
    slug: string;
    timezone: string;
    dine_in_enabled: boolean;
    pickup_enabled: boolean;
    delivery_enabled: boolean;
    shipping_amount: string | null;
    opening_hours: AvailabilitySlot[];
}

export const TENANT_REPOSITORY = Symbol('TENANT_REPOSITORY')

export interface TenantRow extends Tenant {
    license_type: LicenseType | null;
    license_expires_at: Date | null;
    created_at: Date;
}

export interface CreateTenantData {
    name: string;
    slug: string;
    store: { name: string; slug: string; address: string | null };
    ownerId: string;
}

// Solo lo que el PATCH puede cambiar: la licencia tiene su propio endpoint.
export interface TenantPatch {
    name?: string;
    is_active?: boolean;
}

export interface TenantMembershipRow {
    tenant_id: string;
    name: string;
    slug: string;
    role: string;
    // Estado del vinculo (users_tenants.is_active).
    is_active: boolean;
    // Estado del tenant (tenants.is_active).
    tenant_active: boolean;
}

export interface ITenantRepository{
    list():Promise<TenantRow[]>;
    findById(tenantId: string):Promise<TenantRow | null>;
    // `tx` permite que la escritura comparta transaccion con la auditoria.
    update(tenantId: string, patch: TenantPatch, tx?: SqlExecutor):Promise<TenantRow | null>;
    // Bloquea la fila para que dos renovaciones concurrentes no se pisen.
    findByIdForUpdate(tenantId: string, tx: SqlExecutor):Promise<TenantRow | null>;
    updateLicense(tenantId: string, license: TenantLicense, tx: SqlExecutor):Promise<TenantRow | null>;
    createWithOwner(data: CreateTenantData, tx?: SqlExecutor):Promise<{ tenant: TenantRow; store: StoreRow }>;
    findBySlug(slug:string):Promise<Tenant | null>;
    isActiveMember(tenantId:string, userId:string):Promise<boolean>;
    // Una fila por tenant para las membresias del usuario, incluyendo tenants inactivos.
    listMemberships(userId:string):Promise<TenantMembershipRow[]>;
    isStoreOfTenant(tenantId:string, storeId:string):Promise<boolean>;
    // null = sin restriccion (owner/root); para un empleado, sus locales activos asignados.
    allowedStoreIds(tenantId:string, userId:string):Promise<string[] | null>;
    findActiveStoreBySlug(tenantId:string, slug:string):Promise<ActiveStorePublic | null>;
}
