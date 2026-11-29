import type { SqlExecutor } from "src/db/unit-of-work";

export const EMPLOYEE_REPOSITORY = Symbol('EMPLOYEE_REPOSITORY');

// Roles que el owner puede asignar desde el equipo.
export const MEMBER_ROLES = ['employee', 'owner'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export interface EmployeeRow {
    user_id: string;
    email: string;
    first_name: string;
    last_name: string;
    role: string;
    is_active: boolean;
    store_ids: string[];
    // Permisos directos otorgados a la persona en este tenant (no incluye los del rol).
    permissions: string[];
}

export interface CreateEmployeeData {
    email: string;
    password_hash: string;
    first_name: string;
    last_name: string;
    role: MemberRole;
    // Solo se usan con role employee; el owner ve todos los locales.
    store_ids: string[];
}

export interface EmployeePatch {
    first_name?: string;
    last_name?: string;
    is_active?: boolean;
}

export interface IEmployeeRepository {
    list(tenantId: string): Promise<EmployeeRow[]>;
    findMember(tenantId: string, userId: string, tx?: SqlExecutor): Promise<EmployeeRow | null>;
    areActiveStoresOfTenant(tenantId: string, storeIds: string[]): Promise<boolean>;
    create(tenantId: string, data: CreateEmployeeData): Promise<EmployeeRow>;
    update(tenantId: string, userId: string, patch: EmployeePatch): Promise<EmployeeRow>;
    replaceStores(tenantId: string, userId: string, storeIds: string[]): Promise<EmployeeRow>;
    setMetrics(tenantId: string, userId: string, enabled: boolean): Promise<EmployeeRow>;
    // Serializa los cambios de owners del tenant hasta el fin de la transaccion.
    lockTenantOwners(tenantId: string, tx: SqlExecutor): Promise<void>;
    countActiveOwners(tenantId: string, excludeUserId: string, tx: SqlExecutor): Promise<number>;
    // storeIds reemplaza los locales del tenant (al pasar a employee); null los deja como estan.
    setRole(tenantId: string, userId: string, role: MemberRole, storeIds: string[] | null, tx: SqlExecutor): Promise<void>;
}
