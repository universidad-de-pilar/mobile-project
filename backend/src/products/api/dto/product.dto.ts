import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateIf, ValidateNested, Matches, MaxLength } from "class-validator";
import { MAX_GROUPS_PER_PRODUCT } from "src/option-groups/domain/option-group.entity";
import {
    MAX_COMBO_SLOTS, MAX_ITEMS_PER_SLOT, MAX_SLOT_ITEM_QUANTITY, MAX_SLOT_SELECT, PRICE_PATTERN,
} from "src/products/domain/product-combo";
import { AvailabilitySlotDto } from "src/shared/api/availability-slot.dto";
import { PriceDto } from "src/shared/api/price.dto";
import { MAX_PRICES_PER_PRODUCT } from "src/shared/domain/pricing";
import { MAX_SLOTS_PER_OWNER } from "src/shared/domain/schedule";

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// Optional field that, when sent, must not be null (NOT NULL columns).
const IsDefinedIfSent = () => ValidateIf((_, value) => value !== undefined);

const PRODUCT_TYPES = ['simple', 'combo'] as const;
const SLOT_KINDS = ['fixed', 'choice'] as const;

export class ComboSlotItemDto {
    // Identidad de un item existente (F6-N5); sin id se crea.
    @IsOptional()
    @IsUUID()
    slot_item_id?: string;

    @IsUUID()
    product_id: string;

    // Ausente equivale a 1.
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(MAX_SLOT_ITEM_QUANTITY)
    quantity?: number;

    // Ausente equivale a "0.00"; 0 = hijo incluido en el precio del combo.
    @IsOptional()
    @Matches(PRICE_PATTERN)
    price_delta?: string;

    // Opcion preseleccionada del slot de eleccion (upgrade, F6-D-3); ausente equivale a false.
    @IsOptional()
    @IsBoolean()
    is_default?: boolean;
}

export class ComboSlotDto {
    // Identidad de un slot existente (F6-N5); sin id se crea.
    @IsOptional()
    @IsUUID()
    slot_id?: string;

    // En los slots fijos se autocompleta con el nombre del hijo.
    @IsOptional()
    @Transform(trim)
    @IsString()
    @Length(1, 80)
    name?: string;

    @IsIn(SLOT_KINDS)
    kind: 'fixed' | 'choice';

    // fixed fuerza 1/1; choice: 0..20 y maximo 1..20.
    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(MAX_SLOT_SELECT)
    min_select?: number;

    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(MAX_SLOT_SELECT)
    max_select?: number;

    @IsArray()
    @ArrayMaxSize(MAX_ITEMS_PER_SLOT)
    @ValidateNested({ each: true })
    @Type(() => ComboSlotItemDto)
    items: ComboSlotItemDto[];
}

export class ComboStructureDto {
    @IsArray()
    @ArrayMaxSize(MAX_COMBO_SLOTS)
    @ValidateNested({ each: true })
    @Type(() => ComboSlotDto)
    slots: ComboSlotDto[];
}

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

    @Matches(PRICE_PATTERN)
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

    // Ausente = simple sin estructura (F6-D-1); con slots = combo.
    @IsOptional()
    @IsIn(PRODUCT_TYPES)
    product_type?: 'simple' | 'combo';

    // Estructura del combo; ausente = sin estructura. En el alta null equivale a ausente.
    @IsOptional()
    @IsObject()
    @ValidateNested()
    @Type(() => ComboStructureDto)
    combo?: ComboStructureDto;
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
    @Matches(PRICE_PATTERN)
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

    // undefined = sin cambios; null = 400. Cambiar a simple borra la estructura.
    @IsDefinedIfSent()
    @IsIn(PRODUCT_TYPES)
    product_type?: 'simple' | 'combo';

    // undefined = sin cambios; null = 400; slots [] = quitar la estructura (solo al pasar a simple).
    @IsDefinedIfSent()
    @IsObject()
    @ValidateNested()
    @Type(() => ComboStructureDto)
    combo?: ComboStructureDto;
}

// Agotado por local: true = INSERT idempotente, false = DELETE. Sold_out es obligatorio.
export class SetProductStoreAvailabilityDto {
    @IsBoolean()
    sold_out: boolean;
}
