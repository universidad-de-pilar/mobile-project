import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, IsUUID, Length, ValidateIf, ValidateNested } from "class-validator";
import { AvailabilitySlotDto } from "src/shared/api/availability-slot.dto";
import { MAX_SLOTS_PER_OWNER } from "src/shared/domain/schedule";

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// Optional field that, when sent, must not be null (NOT NULL columns).
const IsDefinedIfSent = () => ValidateIf((_, value) => value !== undefined);

export class ListCategoriesQueryDto {
    // Opcional para owner/root; obligatorio para el empleado (lo resuelve el caso de uso).
    @IsOptional()
    @IsUUID()
    store_id?: string;
}

export class CreateCategoryDto {
    @Transform(trim)
    @IsString()
    @Length(1, 80)
    name: string;

    @IsOptional()
    @IsInt()
    sort_order?: number;
}

export class UpdateCategoryDto {
    @IsDefinedIfSent()
    @Transform(trim)
    @IsString()
    @Length(1, 80)
    name?: string;

    @IsDefinedIfSent()
    @IsInt()
    sort_order?: number;

    @IsDefinedIfSent()
    @IsArray()
    @ArrayMaxSize(MAX_SLOTS_PER_OWNER)
    @ValidateNested({ each: true })
    @Type(() => AvailabilitySlotDto)
    slots?: AvailabilitySlotDto[];
}
