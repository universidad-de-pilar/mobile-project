import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import {
    IMetricsRepository, MetricsDay, MetricsHour, MetricsOrigin, MetricsProduct, MetricsRange, MetricsSummary,
} from "../domain/metrics.repository";

// ix_orders_store_created cubre tenant + local + rango de created_at.
const RANGE_WHERE = `o.tenant_id = $1 AND o.store_id = $2 AND o.created_at >= $3 AND o.created_at < $4`;
const SALES_ONLY = `o.status <> 'cancelada'`;

const SUMMARY_SQL = `
    SELECT
        count(*) FILTER (WHERE o.status <> 'cancelada')::int AS orders,
        ROUND(COALESCE(SUM(o.total) FILTER (WHERE o.status <> 'cancelada'), 0::numeric), 2)::text AS revenue,
        ROUND(SUM(o.total) FILTER (WHERE o.status <> 'cancelada')
              / NULLIF(count(*) FILTER (WHERE o.status <> 'cancelada'), 0), 2)::text AS avg_ticket,
        count(*) FILTER (WHERE o.status = 'cancelada')::int AS cancelled,
        count(*)::int AS total_orders,
        ROUND(count(*) FILTER (WHERE o.status = 'cancelada')::numeric / NULLIF(count(*), 0), 4)::text AS cancellation_rate,
        ROUND(EXTRACT(EPOCH FROM AVG(o.status_changed_at - o.created_at) FILTER (WHERE o.status = 'entregada')))::int
            AS delivery_seconds_avg
    FROM orders o
    WHERE ${RANGE_WHERE}`;

const BY_DAY_SQL = `
    SELECT to_char(o.created_at AT TIME ZONE $5::text, 'YYYY-MM-DD') AS day,
           count(*)::int AS orders, ROUND(SUM(o.total), 2)::text AS revenue
    FROM orders o
    WHERE ${RANGE_WHERE} AND ${SALES_ONLY}
    GROUP BY 1 ORDER BY 1`;

const BY_HOUR_SQL = `
    SELECT EXTRACT(HOUR FROM o.created_at AT TIME ZONE $5::text)::int AS hour,
           count(*)::int AS orders, ROUND(SUM(o.total), 2)::text AS revenue
    FROM orders o
    WHERE ${RANGE_WHERE} AND ${SALES_ONLY}
    GROUP BY 1 ORDER BY 1`;

const BY_ORIGIN_SQL = `
    SELECT CASE WHEN o.created_by IS NOT NULL THEN 'backoffice'
                WHEN o.source_screen_id IS NULL THEN 'no_qr' ELSE 'qr' END AS origin,
           count(*)::int AS orders, ROUND(SUM(o.total), 2)::text AS revenue
    FROM orders o
    WHERE ${RANGE_WHERE} AND ${SALES_ONLY}
    GROUP BY 1 ORDER BY 1`;

// El JOIN repite tenant para no cruzar items de otro tenant con el mismo order_id.
const TOP_PRODUCTS_SQL = `
    SELECT oi.product_name, SUM(oi.quantity)::int AS quantity, ROUND(SUM(oi.line_total), 2)::text AS revenue
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.order_id AND oi.tenant_id = o.tenant_id
    WHERE ${RANGE_WHERE} AND ${SALES_ONLY}
    GROUP BY oi.product_name
    ORDER BY SUM(oi.quantity) DESC, SUM(oi.line_total) DESC, oi.product_name
    LIMIT 10`;

@Injectable()
export class PostgreMetricsRepository implements IMetricsRepository {

    constructor(private readonly db: DataSource){}

    private params(tenantId: string, range: MetricsRange): unknown[] {
        return [tenantId, range.store_id, range.from, range.to];
    }

    async summary(tenantId: string, range: MetricsRange): Promise<MetricsSummary> {
        const rows = await this.db.query(SUMMARY_SQL, this.params(tenantId, range));
        return rows[0];
    }

    byDay(tenantId: string, range: MetricsRange): Promise<MetricsDay[]> {
        return this.db.query(BY_DAY_SQL, [...this.params(tenantId, range), range.tz]);
    }

    byHour(tenantId: string, range: MetricsRange): Promise<MetricsHour[]> {
        return this.db.query(BY_HOUR_SQL, [...this.params(tenantId, range), range.tz]);
    }

    byOrigin(tenantId: string, range: MetricsRange): Promise<MetricsOrigin[]> {
        return this.db.query(BY_ORIGIN_SQL, this.params(tenantId, range));
    }

    topProducts(tenantId: string, range: MetricsRange): Promise<MetricsProduct[]> {
        return this.db.query(TOP_PRODUCTS_SQL, this.params(tenantId, range));
    }
}
