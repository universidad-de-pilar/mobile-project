import { IsISO8601, Matches } from "class-validator";
import { ISO_INSTANT_OFFSET } from "src/metrics/api/dto/sales-metrics-query.dto";

export class PlatformMetricsQueryDto {
    @IsISO8601({ strict: true })
    @Matches(ISO_INSTANT_OFFSET)
    from: string;

    @IsISO8601({ strict: true })
    @Matches(ISO_INSTANT_OFFSET)
    to: string;
}
