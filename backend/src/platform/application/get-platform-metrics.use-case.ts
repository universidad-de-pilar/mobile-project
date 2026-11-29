import { Inject, Injectable } from "@nestjs/common";
import { invalidRange } from "src/metrics/domain/metrics.errors";
import {
    PLATFORM_REPOSITORY, type IPlatformRepository, type PlatformTenantMetrics,
} from "../domain/platform.repository";

export interface PlatformMetricsQuery {
    from: string;
    to: string;
}

export interface PlatformMetricsResult {
    period: { from: string; to: string };
    summary: {
        active_tenants: number;
        suspended_tenants: number;
        total_stores: number;
        orders: number;
        revenue: string;
        avg_ticket: string | null;
    };
    tenants: (PlatformTenantMetrics & { days_since_last_order: number | null })[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_MS = 366 * DAY_MS;

// Dias completos sin pedidos; null si el comercio nunca vendio.
const daysSince = (lastOrderAt: Date | null, now: Date): number | null =>
    lastOrderAt === null ? null : Math.max(0, Math.floor((now.getTime() - lastOrderAt.getTime()) / DAY_MS));

@Injectable()
export class GetPlatformMetricsUseCase {

    constructor(
        @Inject(PLATFORM_REPOSITORY)
        private readonly platformRepository: IPlatformRepository,
    ){}

    // `now` inyectable para que days_since_last_order sea testeable.
    async execute(query: PlatformMetricsQuery, now: Date = new Date()): Promise<PlatformMetricsResult> {
        const from = Date.parse(query.from);
        const to = Date.parse(query.to);
        if (Number.isNaN(from) || Number.isNaN(to) || from >= to || to - from > MAX_RANGE_MS) throw invalidRange();

        const range = { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
        const { summary, tenants } = await this.platformRepository.metrics(range);

        return {
            period: range,
            summary,
            tenants: tenants.map((tenant) => ({
                ...tenant,
                days_since_last_order: daysSince(tenant.last_order_at, now),
            })),
        };
    }
}
