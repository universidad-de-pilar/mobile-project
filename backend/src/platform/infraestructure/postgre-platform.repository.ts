import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import {
    IPlatformRepository, PlatformMetrics, PlatformRange, PlatformSummary, PlatformTenantMetrics,
    PlatformUser, PlatformUserTenant, TenantSummary, TenantSummaryMember, TenantSummaryStore,
} from "../domain/platform.repository";

const TENANT_SQL = `
    SELECT tenant_id, name, slug, is_active, license_type, license_expires_at, created_at
    FROM tenants WHERE tenant_id = $1`;

// Devuelve todos los locales del comercio (activos o no) y cuenta solo sus pantallas activas.
const STORES_SQL = `
    SELECT s.store_id, s.name, s.slug, s.address, s.phone, s.whatsapp_number, s.is_active,
           count(sc.screen_id)::int AS screens_count
    FROM stores s
    LEFT JOIN screens sc ON sc.store_id = s.store_id AND sc.tenant_id = s.tenant_id AND sc.is_active = true
    WHERE s.tenant_id = $1
    GROUP BY s.store_id
    ORDER BY s.created_at, s.store_id`;

const MEMBERS_SQL = `
    SELECT u.user_id, u.email, u.first_name, u.last_name, r.name AS role, ut.is_active
    FROM users_tenants ut
    JOIN users u ON u.user_id = ut.user_id
    JOIN roles r ON r.role_id = ut.role_id
    WHERE ut.tenant_id = $1
    ORDER BY u.first_name, u.last_name, u.user_id`;

const LAST_ORDER_SQL = `
    SELECT max(created_at) AS last_order_at FROM orders WHERE tenant_id = $1`;

const USERS_SQL = `
    SELECT u.user_id, u.email, u.first_name, u.last_name, u.is_active,
           EXISTS (SELECT 1 FROM users_roles ur JOIN roles r ON r.role_id = ur.role_id
                   WHERE ur.user_id = u.user_id AND r.name = 'root') AS is_root
    FROM users u
    ORDER BY u.email`;

const USER_TENANTS_SQL = `
    SELECT ut.user_id, t.tenant_id, t.name, t.slug, r.name AS role, ut.is_active
    FROM users_tenants ut
    JOIN tenants t ON t.tenant_id = ut.tenant_id
    JOIN roles r ON r.role_id = ut.role_id
    ORDER BY t.name, t.tenant_id`;

const SUMMARY_SQL = `
    SELECT
        (SELECT count(*)::int FROM tenants WHERE is_active) AS active_tenants,
        (SELECT count(*)::int FROM tenants WHERE NOT is_active) AS suspended_tenants,
        (SELECT count(*)::int FROM stores) AS total_stores,
        count(*) FILTER (WHERE status <> 'cancelada')::int AS orders,
        ROUND(COALESCE(SUM(total - COALESCE(shipping_amount, 0::numeric)) FILTER (WHERE status <> 'cancelada'), 0::numeric), 2)::text AS revenue,
        ROUND(SUM(total - COALESCE(shipping_amount, 0::numeric)) FILTER (WHERE status <> 'cancelada')
              / NULLIF(count(*) FILTER (WHERE status <> 'cancelada'), 0), 2)::text AS avg_ticket
    FROM orders
    WHERE created_at >= $1 AND created_at < $2`;

// Los agregados del periodo van en un CTE propio: unir stores y orders multiplicaria los importes.
const TENANTS_METRICS_SQL = `
    WITH period_orders AS (
        SELECT tenant_id,
               count(*) FILTER (WHERE status <> 'cancelada')::int AS orders,
               ROUND(COALESCE(SUM(total - COALESCE(shipping_amount, 0::numeric)) FILTER (WHERE status <> 'cancelada'), 0::numeric), 2)::text AS revenue
        FROM orders
        WHERE created_at >= $1 AND created_at < $2
        GROUP BY tenant_id
    )
    SELECT t.tenant_id, t.name, t.slug, t.is_active,
           (SELECT count(*)::int FROM stores s WHERE s.tenant_id = t.tenant_id) AS stores,
           COALESCE(po.orders, 0) AS orders,
           COALESCE(po.revenue, '0.00') AS revenue,
           (SELECT max(o.created_at) FROM orders o WHERE o.tenant_id = t.tenant_id) AS last_order_at
    FROM tenants t
    LEFT JOIN period_orders po ON po.tenant_id = t.tenant_id
    ORDER BY t.name, t.tenant_id`;

@Injectable()
export class PostgrePlatformRepository implements IPlatformRepository {

    constructor(private readonly db: DataSource){}

    async tenantSummary(tenantId: string): Promise<TenantSummary | null> {
        const [tenant] = await this.db.query(TENANT_SQL, [tenantId]);
        if (!tenant) return null;

        const [stores, members, [lastOrder]] = await Promise.all([
            this.db.query(STORES_SQL, [tenantId]) as Promise<TenantSummaryStore[]>,
            this.db.query(MEMBERS_SQL, [tenantId]) as Promise<TenantSummaryMember[]>,
            this.db.query(LAST_ORDER_SQL, [tenantId]) as Promise<{ last_order_at: Date | null }[]>,
        ]);

        return { ...tenant, stores, members, last_order_at: lastOrder?.last_order_at ?? null };
    }

    async listUsers(): Promise<PlatformUser[]> {
        const [users, links] = await Promise.all([
            this.db.query(USERS_SQL) as Promise<Omit<PlatformUser, 'tenants'>[]>,
            this.db.query(USER_TENANTS_SQL) as Promise<(PlatformUserTenant & { user_id: string })[]>,
        ]);

        const byUser = new Map<string, PlatformUserTenant[]>();
        for (const { user_id, ...link } of links) {
            byUser.set(user_id, [...(byUser.get(user_id) ?? []), link]);
        }
        return users.map((user) => ({ ...user, tenants: byUser.get(user.user_id) ?? [] }));
    }

    async metrics(range: PlatformRange): Promise<PlatformMetrics> {
        const params = [range.from, range.to];
        const [summary, tenants] = await Promise.all([
            this.db.query(SUMMARY_SQL, params) as Promise<PlatformSummary[]>,
            this.db.query(TENANTS_METRICS_SQL, params) as Promise<PlatformTenantMetrics[]>,
        ]);
        return { summary: summary[0], tenants };
    }
}
