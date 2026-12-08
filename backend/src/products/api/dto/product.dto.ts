import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, IsUUID, Length, ValidateIf, ValidateNested, Matches, MaxLength } from "class-validator";
import { MAX_GROUPS_PER_PRODUCT } from "src/option-groups/domain/option-group.entity";
import { AvailabilitySlotDto } from "src/shared/api/availability-slot.dto";
import { PriceDto } from "src/shared/api/price.dto";
import { MAX_PRICES_PER_PRODUCT } from "src/shared/domain/pricing";
import { MAX_SLOTS_PER_OWNER } from "src/shared/domain/schedule";

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// Optional field that, when sent, must not be null (NOT NULL columns).
const IsDefinedIfSent = () => ValidateIf((_, value) => value !== undefined);

const PRICE = /^[0-9]{1,7}(\.[0-9]{1,2})?$/;

export class ListProductsQueryDto {
    // Opcional para owner/root; obligatorio para el empleado (lo resuelve el caso de uso).
    @IsOptional()
    @IsUUID()
    store_id?: string;

    @IsOptional()
    @IsUUID()
    category_id?: string;
}

export class CreateProductDto {
    @IsUUID()
    category_id: string;

    @Transform(trim)
    @IsString()
    @Length(1, 80)
    name: string;

    @IsOptional()
    @IsString()
    @MaxLength(500)
    description?: string;

    @Matches(PRICE)
    price: string;

    @Transform(trim)
    @IsString()
    @Length(1, 64)
    sku: string;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    tags?: string[];

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(MAX_SLOTS_PER_OWNER)
    @ValidateNested({ each: true })
    @Type(() => AvailabilitySlotDto)
    slots?: AvailabilitySlotDto[];

    // Condicionados de precio; ausente en el alta equivale a [].
    @IsOptional()
    @IsArray()
    @ArrayMaxSize(MAX_PRICES_PER_PRODUCT)
    @ValidateNested({ each: true })
    @Type(() => PriceDto)
    prices?: PriceDto[];

    // Grupos de opciones del tenant; el orden del arreglo es el sort_order del producto.
    @IsOptional()
    @IsArray()
    @IsUUID('all', { each: true })
    @ArrayMaxSize(MAX_GROUPS_PER_PRODUCT)
    option_groups?: string[];
}

export class UpdateProductDto {
    @IsDefinedIfSent()
    @IsUUID()
    category_id?: string;

    @IsDefinedIfSent()
    @Transform(trim)
    @IsString()
    @Length(1, 80)
    name?: string;

    @IsOptional()
    @IsString()
    @MaxLength(500)
    description?: string | null;

    @IsDefinedIfSent()
    @Matches(PRICE)
    price?: string;

    @IsDefinedIfSent()
    @Transform(trim)
    @IsString()
    @Length(1, 64)
    sku?: string;

    @IsDefinedIfSent()
    @IsArray()
    @IsString({ each: true })
    tags?: string[];

    @IsDefinedIfSent()
    @IsArray()
    @ArrayMaxSize(MAX_SLOTS_PER_OWNER)
    @ValidateNested({ each: true })
    @Type(() => AvailabilitySlotDto)
    slots?: AvailabilitySlotDto[];

    // undefined = sin cambios; [] = quitar todos; null = 400.
    @IsDefinedIfSent()
    @IsArray()
    @ArrayMaxSize(MAX_PRICES_PER_PRODUCT)
    @ValidateNested({ each: true })
    @Type(() => PriceDto)
    prices?: PriceDto[];

    // undefined = sin cambios; [] = quitar todos; null = 400.
    @IsDefinedIfSent()
    @IsArray()
    @IsUUID('all', { each: true })
    @ArrayMaxSize(MAX_GROUPS_PER_PRODUCT)
    option_groups?: string[];
}

// Agotado por local: true = INSERT idempotente, false = DELETE. Sold_out es obligatorio.
export class SetProductStoreAvailabilityDto {
    @IsBoolean()
    sold_out: boolean;
}
