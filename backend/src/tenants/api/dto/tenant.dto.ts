import { Transform, Type } from "class-transformer";
import { IsBoolean, IsEmail, IsIn, IsISO8601, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from "class-validator";
import { PASSWORD_MESSAGE, PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from "src/auth/api/dto/password-rule";
import { ISO_INSTANT_OFFSET } from "src/metrics/api/dto/sales-metrics-query.dto";
import { LICENSE_ACTIONS, type LicenseActionType } from "../../domain/license";
import { SLUG_FORMAT } from "../../domain/tenant-slug";

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// Optional field that, when sent, must not be null (NOT NULL columns).
const IsDefinedIfSent = () => ValidateIf((_, value) => value !== undefined);

const SLUG_MESSAGE = 'slug must be 3 to 30 lowercase letters, digits or hyphens, not starting or ending with a hyphen';

export class CreateTenantStoreDto {
    @Transform(trim)
    @IsString()
    @Length(1, 150)
    name: string;

    @Matches(SLUG_FORMAT, { message: SLUG_MESSAGE })
    slug: string;

    @IsOptional()
    @IsString()
    @MaxLength(255)
    address?: string;
}

// Mismas reglas que RegisterUserDto.
export class CreateTenantOwnerDto {
    @IsString()
    @Length(3, 100)
    first_name: string;

    @IsString()
    @Length(3, 100)
    last_name: string;

    @IsString()
    @MinLength(PASSWORD_MIN_LENGTH)
    @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
    password: string;
}

export class CreateTenantDto {
    @Transform(trim)
    @IsString()
    @Length(1, 150)
    name: string;

    @Matches(SLUG_FORMAT, { message: SLUG_MESSAGE })
    slug: string;

    @ValidateNested()
    @Type(() => CreateTenantStoreDto)
    store: CreateTenantStoreDto;

    @IsEmail()
    owner_email: string;

    // Si viene, se crea el usuario dueno junto con el tenant.
    @IsOptional()
    @ValidateNested()
    @Type(() => CreateTenantOwnerDto)
    owner?: CreateTenantOwnerDto;
}

export class UpdateTenantDto {
    @IsDefinedIfSent()
    @Transform(trim)
    @IsString()
    @Length(1, 150)
    name?: string;

    @IsDefinedIfSent()
    @IsBoolean()
    is_active?: boolean;
}

export class TenantLicenseDto {
    @IsIn(LICENSE_ACTIONS)
    action: LicenseActionType;

    @ValidateIf((dto: TenantLicenseDto) => dto.action === 'demo' || dto.action === 'extend')
    @IsInt()
    @Min(1)
    @Max(365)
    days?: number;

    @ValidateIf((dto: TenantLicenseDto) => dto.action === 'set_date')
    @IsISO8601({ strict: true })
    @Matches(ISO_INSTANT_OFFSET)
    expires_at?: string;
}
