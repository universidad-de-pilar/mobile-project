import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  MAX_OPTION_QUANTITY,
  MAX_OPTIONS_PER_GROUP,
  OPTION_GROUP_KINDS,
  OPTION_GROUP_SELECTION_TYPES,
  type OptionGroupKind,
  type OptionGroupSelectionType,
} from '../../domain/option-group.entity';
import { PRICE_RE } from 'src/shared/domain/pricing';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Forma de una opcion; el orden del arreglo es el sort_order.
export class OptionInputDto {
  // F5-N6: en el PATCH identifica la opcion a actualizar; ausente crea una opcion nueva (POST lo ignora).
  @IsOptional()
  @IsUUID()
  option_id?: string;

  @Transform(trim)
  @IsString()
  @Length(1, 80)
  name: string;

  // Opcional: ausente equivale a 0.00 (opcion incluida o quitar ingrediente).
  @IsOptional()
  @Matches(PRICE_RE)
  price_delta?: string;

  @IsOptional()
  @IsBoolean()
  is_default?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_OPTION_QUANTITY)
  max_quantity?: number;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

// POST y PATCH comparten el cuerpo completo; PATCH reemplaza el grupo entero.
export class OptionGroupBodyDto {
  @Transform(trim)
  @IsString()
  @Length(1, 80)
  name: string;

  @IsIn([...OPTION_GROUP_KINDS])
  kind: OptionGroupKind;

  @IsIn([...OPTION_GROUP_SELECTION_TYPES])
  selection_type: OptionGroupSelectionType;

  @IsInt()
  @Min(0)
  @Max(MAX_OPTIONS_PER_GROUP)
  min_select: number;

  @IsInt()
  @Min(1)
  @Max(MAX_OPTIONS_PER_GROUP)
  max_select: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_OPTIONS_PER_GROUP)
  @ValidateNested({ each: true })
  @Type(() => OptionInputDto)
  options?: OptionInputDto[];
}
