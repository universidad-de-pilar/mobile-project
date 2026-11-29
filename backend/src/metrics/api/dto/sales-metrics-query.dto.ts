import { IsISO8601, IsNotEmpty, IsString, IsUUID, Matches } from "class-validator";

// Instante completo: exige hora y offset explicito (Z o +-hh:mm); una fecha suelta no alcanza.
export const ISO_INSTANT_OFFSET = /(?:Z|[+-]\d{2}:\d{2})$/;

export class SalesMetricsQueryDto {
    @IsUUID()
    store_id: string;

    @IsISO8601({ strict: true })
    @Matches(ISO_INSTANT_OFFSET)
    from: string;

    @IsISO8601({ strict: true })
    @Matches(ISO_INSTANT_OFFSET)
    to: string;

    @IsString()
    @IsNotEmpty()
    tz: string;
}
