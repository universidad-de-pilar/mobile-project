import { Inject, Injectable } from "@nestjs/common";
import { canAccessStore } from "src/tenants/domain/store-access";
import { TENANT_REPOSITORY, type ITenantRepository } from "src/tenants/domain/tenant.repository";
import { invalidRange, invalidTimeZone, storeNotFound } from "../domain/metrics.errors";
import { METRICS_REPOSITORY, type IMetricsRepository, type SalesMetrics } from "../domain/metrics.repository";
import { isValidTimeZone } from "../domain/time-zone";

export interface SalesMetricsQuery {
    store_id: string;
    from: string;
    to: string;
    tz: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_MS = 366 * DAY_MS;

// Misma porcion transcurrida del periodo anterior: hoy hasta las 11 contra ayer hasta las 11.
const previousSlice = (from: number, to: number, now: number) => {
    const length = to - from;
    // effectiveTo nunca baja de from: un rango futuro deja el recorte anterior vacio, no invertido.
    const effectiveTo = Math.max(Math.min(to, now), from);
    return { from: from - length, to: effectiveTo - length };
};

@Injectable()
export class GetSalesMetricsUseCase {

    constructor(
        @Inject(METRICS_REPOSITORY)
        private readonly metricsRepository: IMetricsRepository,
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
    ){}

    async execute(tenantId: string, query: SalesMetricsQuery, userId: string, now: Date = new Date()): Promise<SalesMetrics> {
        if (!isValidTimeZone(query.tz)) throw invalidTimeZone();

        const from = Date.parse(query.from);
        const to = Date.parse(query.to);
        if (Number.isNaN(from) || Number.isNaN(to) || from >= to || to - from > MAX_RANGE_MS) throw invalidRange();

        if (!(await this.tenantRepository.isStoreOfTenant(tenantId, query.store_id))
            || !(await canAccessStore(this.tenantRepository, tenantId, userId, query.store_id))) throw storeNotFound();

        const previous = previousSlice(from, to, now.getTime());
        const range = { store_id: query.store_id, from: new Date(from).toISOString(), to: new Date(to).toISOString(), tz: query.tz };
        const previousRange = {
            ...range, from: new Date(previous.from).toISOString(), to: new Date(previous.to).toISOString(),
        };

        const [summary, previousSummary, by_day, by_hour, by_origin, top_products, by_payment_method, refunded_total, pending_refunds]
            = await Promise.all([
            this.metricsRepository.summary(tenantId, range),
            this.metricsRepository.summary(tenantId, previousRange),
            this.metricsRepository.byDay(tenantId, range),
            this.metricsRepository.byHour(tenantId, range),
            this.metricsRepository.byOrigin(tenantId, range),
            this.metricsRepository.topProducts(tenantId, range),
            this.metricsRepository.byPaymentMethod(tenantId, range),
            this.metricsRepository.refundedTotal(tenantId, range),
            this.metricsRepository.pendingRefunds(tenantId, query.store_id),
        ]);

        return {
            period: { from: range.from, to: range.to, tz: query.tz },
            summary, previous: previousSummary, by_day, by_hour, by_origin, top_products,
            by_payment_method, refunded_total, pending_refunds,
        };
    }
}
