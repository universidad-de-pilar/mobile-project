import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import type { SqlExecutor } from "src/db/unit-of-work";
import {
    AuditEntry, AuditPage, AuditQuery, AuditRecord, IAuditRepository,
} from "../domain/audit.repository";

interface AuditLogRow {
    audit_id: string;
    actor_user_id: string;
    actor_email: string;
    tenant_id: string | null;
    tenant_slug: string | null;
    action: string;
    target: string | null;
    metadata: Record<string, unknown> | null;
    created_at: Date;
}

const INSERT_SQL = `
    INSERT INTO root_audit_log (actor_user_id, tenant_id, action, target, metadata)
    VALUES ($1, $2, $3, $4, $5::jsonb)`;

const WHERE_SQL = `($1::uuid IS NULL OR a.tenant_id = $1::uuid)`;

const LIST_SQL = `
    SELECT a.audit_id, a.actor_user_id, u.email AS actor_email, a.tenant_id, t.slug AS tenant_slug,
           a.action, a.target, a.metadata, a.created_at
    FROM root_audit_log a
    JOIN users u ON u.user_id = a.actor_user_id
    LEFT JOIN tenants t ON t.tenant_id = a.tenant_id
    WHERE ${WHERE_SQL}
    ORDER BY a.created_at DESC, a.audit_id DESC
    LIMIT $2 OFFSET $3`;

const COUNT_SQL = `SELECT count(*)::int AS total FROM root_audit_log a WHERE ${WHERE_SQL}`;

const toRecord = (row: AuditLogRow): AuditRecord => ({
    audit_id: row.audit_id,
    actor: { user_id: row.actor_user_id, email: row.actor_email },
    tenant: row.tenant_id === null ? null : { tenant_id: row.tenant_id, slug: row.tenant_slug! },
    action: row.action,
    target: row.target,
    metadata: row.metadata ?? {},
    created_at: row.created_at,
});

@Injectable()
export class PostgreAuditRepository implements IAuditRepository {

    constructor(private readonly db: DataSource){}

    async record(entry: AuditEntry, tx?: SqlExecutor): Promise<void> {
        const executor = tx ?? this.db;
        await executor.query(INSERT_SQL, [
            entry.actor_user_id,
            entry.tenant_id,
            entry.action,
            entry.target,
            JSON.stringify(entry.metadata ?? {}),
        ]);
    }

    async list(query: AuditQuery): Promise<AuditPage> {
        const tenantId = query.tenant_id ?? null;
        const offset = (query.page - 1) * query.limit;
        const [rows, [{ total }]] = await Promise.all([
            this.db.query(LIST_SQL, [tenantId, query.limit, offset]) as Promise<AuditLogRow[]>,
            this.db.query(COUNT_SQL, [tenantId]) as Promise<{ total: number }[]>,
        ]);
        return {
            data: rows.map(toRecord),
            meta: { page: query.page, limit: query.limit, total },
        };
    }
}
