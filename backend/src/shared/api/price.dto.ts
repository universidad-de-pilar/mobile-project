import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsDateString, IsOptional, Matches, ValidateNested } from "class-validator";
import { DATE_RE, MAX_PRICE_SLOTS, PRICE_RE } from "src/shared/domain/pricing";
import { AvailabilitySlotDto } from "./availability-slot.dto";

// Forma del precio condicionado; la semantica (from <= to, sin fechas ni franjas, solape) la valida el caso de uso.
export class PriceDto {
    @Matches(PRICE_RE)
    amount: string;

    @IsOptional()
    @Matches(DATE_RE)
    @IsDateString({ strict: true })
    from?: string | null;

    @IsOptional()
    @Matches(DATE_RE)
    @IsDateString({ strict: true })
    to?: string | null;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(MAX_PRICE_SLOTS)
    @ValidateNested({ each: true })
    @Type(() => AvailabilitySlotDto)
    slots?: AvailabilitySlotDto[];
}
