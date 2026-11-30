export const METRICS_REPOSITORY = Symbol('METRICS_REPOSITORY');

// Instantes ISO 8601 y zona IANA con la que se agrupan los dias y las horas.
export interface MetricsRange {
    store_id: string;
    from: string;
    to: string;
    tz: string;
}

export interface MetricsSummary {
    orders: number;
    revenue: string;
    avg_ticket: string | null;
    cancelled: number;
    total_orders: number;
    cancellation_rate: string | null;
    delivery_seconds_avg: number | null;
}

export interface MetricsDay {
    day: string;
    orders: number;
    revenue: string;
}

export interface MetricsHour {
    hour: number;
    orders: number;
    revenue: string;
}

export interface MetricsOrigin {
    origin: 'qr' | 'no_qr' | 'backoffice';
    orders: number;
    revenue: string;
}

export interface MetricsProduct {
    product_name: string;
    quantity: number;
    revenue: string;
}

export interface MetricsPaymentMethod {
    method: 'cash' | 'mercadopago' | 'sin_definir';
    orders: number;
    revenue: string;
}

export interface SalesMetrics {
    period: { from: string; to: string; tz: string };
    summary: MetricsSummary;
    previous: MetricsSummary;
    by_day: MetricsDay[];
    by_hour: MetricsHour[];
    by_origin: MetricsOrigin[];
    top_products: MetricsProduct[];
    by_payment_method: MetricsPaymentMethod[];
    refunded_total: string;
    pending_refunds: number;
}

export interface IMetricsRepository {
    summary(tenantId: string, range: MetricsRange): Promise<MetricsSummary>;
    byDay(tenantId: string, range: MetricsRange): Promise<MetricsDay[]>;
    byHour(tenantId: string, range: MetricsRange): Promise<MetricsHour[]>;
    byOrigin(tenantId: string, range: MetricsRange): Promise<MetricsOrigin[]>;
    topProducts(tenantId: string, range: MetricsRange): Promise<MetricsProduct[]>;
    byPaymentMethod(tenantId: string, range: MetricsRange): Promise<MetricsPaymentMethod[]>;
    refundedTotal(tenantId: string, range: MetricsRange): Promise<string>;
    // Pendientes de reembolso del local, sin filtro de periodo.
    pendingRefunds(tenantId: string, storeId: string): Promise<number>;
}
