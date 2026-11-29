import type { SqlExecutor } from "src/db/unit-of-work";

export const AUDIT_REPOSITORY = Symbol('AUDIT_REPOSITORY');

// Una accion del rol root ya ejecutada; el detalle libre va en metadata.
export interface AuditEntry {
    actor_user_id: string;
    tenant_id: string | null;
    action: string;
    target: string | null;
    metadata?: Record<string, unknown>;
}

export interface AuditQuery {
    page: number;
    limit: number;
    tenant_id?: string;
}

export interface AuditRecord {
    audit_id: string;
    actor: { user_id: string; email: string };
    tenant: { tenant_id: string; slug: string } | null;
    action: string;
    target: string | null;
    metadata: Record<string, unknown>;
    created_at: Date;
}

export interface AuditPage {
    data: AuditRecord[];
    meta: { page: number; limit: number; total: number };
}

export interface IAuditRepository {
    record(entry: AuditEntry, tx?: SqlExecutor): Promise<void>;
    list(query: AuditQuery): Promise<AuditPage>;
}
