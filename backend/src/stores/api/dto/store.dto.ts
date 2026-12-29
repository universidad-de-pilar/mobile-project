import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsString, Length, Matches, MaxLength, ValidateIf, ValidateNested } from "class-validator";
import { AvailabilitySlotDto } from "src/shared/api/availability-slot.dto";
import { PRICE_RE } from "src/shared/domain/pricing";
import { MAX_SLOTS_PER_OWNER } from "src/shared/domain/schedule";

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// Optional field that, when sent, must not be null (NOT NULL column).
const IsDefinedIfSent = () => ValidateIf((_, value) => value !== undefined);

// Nullable column: null clears it, undefined leaves it untouched.
const NullableIfSent = () => ValidateIf((_, value) => value !== undefined && value !== null);

export class UpdateStoreDto {
    @IsDefinedIfSent()
    @Transform(trim)
    @IsString()
    @Length(1, 150)
    name?: string;

    @NullableIfSent()
    @IsString()
    @MaxLength(255)
    address?: string | null;

    @NullableIfSent()
    @IsString()
    @MaxLength(50)
    phone?: string | null;

    @NullableIfSent()
    @Matches(/^\+[1-9][0-9]{7,14}$/, { message: 'whatsapp_number must be in international E.164 format, e.g. +5491112345678' })
    whatsapp_number?: string | null;

    // La validez IANA la decide el caso de uso con Intl, no el DTO.
    @IsDefinedIfSent()
    @Transform(trim)
    @IsString()
    @MaxLength(64)
    timezone?: string;

    @IsDefinedIfSent()
    @IsBoolean()
    dine_in_enabled?: boolean;

    @IsDefinedIfSent()
    @IsBoolean()
    pickup_enabled?: boolean;

    @IsDefinedIfSent()
    @IsBoolean()
    delivery_enabled?: boolean;

    // Mismo formato que los precios; null borra el envio (se coordina con el local).
    @NullableIfSent()
    @IsString()
    @Matches(PRICE_RE)
    shipping_amount?: string | null;

    // undefined = sin cambios; [] = siempre abierto; null = 400. Forma, solape y tope los valida el caso de uso/DTO.
    @IsDefinedIfSent()
    @IsArray()
    @ArrayMaxSize(MAX_SLOTS_PER_OWNER)
    @ValidateNested({ each: true })
    @Type(() => AvailabilitySlotDto)
    opening_hours?: AvailabilitySlotDto[];
}
