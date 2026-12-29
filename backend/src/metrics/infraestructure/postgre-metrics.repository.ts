import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import {
    IMetricsRepository, MetricsDay, MetricsHour, MetricsOrigin, MetricsPaymentMethod, MetricsProduct, MetricsRange, MetricsSummary,
} from "../domain/metrics.repository";

// ix_orders_store_created cubre tenant + local + rango de created_at.
const RANGE_WHERE = `o.tenant_id = $1 AND o.store_id = $2 AND o.created_at >= $3 AND o.created_at < $4`;
const SALES_ONLY = `o.status <> 'cancelada'`;
// El envio no es venta: ingresos y ticket promedio usan solo productos; los reembolsos devuelven el total.
const NET_SALE = `(o.total - COALESCE(o.shipping_amount, 0::numeric))`;

const SUMMARY_SQL = `
    SELECT
        count(*) FILTER (WHERE o.status <> 'cancelada')::int AS orders,
        ROUND(COALESCE(SUM(${NET_SALE}) FILTER (WHERE o.status <> 'cancelada'), 0::numeric), 2)::text AS revenue,
        ROUND(SUM(${NET_SALE}) FILTER (WHERE o.status <> 'cancelada')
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
           count(*)::int AS orders, ROUND(SUM(${NET_SALE}), 2)::text AS revenue
    FROM orders o
    WHERE ${RANGE_WHERE} AND ${SALES_ONLY}
    GROUP BY 1 ORDER BY 1`;

const BY_HOUR_SQL = `
    SELECT EXTRACT(HOUR FROM o.created_at AT TIME ZONE $5::text)::int AS hour,
           count(*)::int AS orders, ROUND(SUM(${NET_SALE}), 2)::text AS revenue
    FROM orders o
    WHERE ${RANGE_WHERE} AND ${SALES_ONLY}
    GROUP BY 1 ORDER BY 1`;

const BY_ORIGIN_SQL = `
    SELECT CASE WHEN o.created_by IS NOT NULL THEN 'backoffice'
                WHEN o.source_screen_id IS NULL THEN 'no_qr' ELSE 'qr' END AS origin,
           count(*)::int AS orders, ROUND(SUM(${NET_SALE}), 2)::text AS revenue
    FROM orders o
    WHERE ${RANGE_WHERE} AND ${SALES_ONLY}
    GROUP BY 1 ORDER BY 1`;

// El JOIN repite tenant para no cruzar items de otro tenant con el mismo order_id.
const TOP_PRODUCTS_SQL = `
    SELECT oi.product_name, SUM(oi.quantity)::int AS quantity, ROUND(SUM(oi.line_total), 2)::text AS revenue
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.order_id AND oi.tenant_id = o.tenant_id
    WHERE ${RANGE_WHERE} AND ${SALES_ONLY} AND oi.line_type = 'product'
    GROUP BY oi.product_name
    ORDER BY SUM(oi.quantity) DESC, SUM(oi.line_total) DESC, oi.product_name
    LIMIT 10`;

// Solo ordenes con datos de pago: las anteriores a la funcionalidad (payment_status NULL) no entran.
const BY_PAYMENT_METHOD_SQL = `
    SELECT COALESCE(o.payment_method, 'sin_definir') AS method,
           count(*)::int AS orders, ROUND(SUM(${NET_SALE}), 2)::text AS revenue
    FROM orders o
    WHERE ${RANGE_WHERE} AND ${SALES_ONLY} AND o.payment_status IS NOT NULL
    GROUP BY 1 ORDER BY 1`;

// Se cuenta el reembolso por refunded_at dentro del periodo consultado.
const REFUNDED_TOTAL_SQL = `
    SELECT ROUND(COALESCE(SUM(o.total), 0::numeric), 2)::text AS refunded_total
    FROM orders o
    WHERE o.tenant_id = $1 AND o.store_id = $2 AND o.payment_status = 'reembolsado'
      AND o.refunded_at >= $3 AND o.refunded_at < $4`;

const PENDING_REFUNDS_SQL = `
    SELECT count(*)::int AS pending_refunds
    FROM orders o
    WHERE o.tenant_id = $1 AND o.store_id = $2 AND o.payment_status = 'a_reembolsar'`;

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

    byPaymentMethod(tenantId: string, range: MetricsRange): Promise<MetricsPaymentMethod[]> {
        return this.db.query(BY_PAYMENT_METHOD_SQL, this.params(tenantId, range));
    }

    async refundedTotal(tenantId: string, range: MetricsRange): Promise<string> {
        const rows = await this.db.query(REFUNDED_TOTAL_SQL, this.params(tenantId, range));
        return rows[0].refunded_total;
    }

    async pendingRefunds(tenantId: string, storeId: string): Promise<number> {
        const rows = await this.db.query(PENDING_REFUNDS_SQL, [tenantId, storeId]);
        return rows[0].pending_refunds;
    }
}
