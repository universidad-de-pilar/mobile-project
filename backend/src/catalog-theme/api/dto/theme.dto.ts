import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  BACKGROUND_TYPES,
  BUTTON_SHAPES,
  CARD_VARIANTS,
  CATEGORY_STYLES,
  CORNER_STYLES,
  HEADER_ALIGNS,
  HEADER_STYLES,
  LOGO_SIZES,
  MAX_THEME_TITLE_LENGTH,
  PALETTES,
  THEME_FONTS,
} from '../../domain/theme';
import type {
  BackgroundType,
  ButtonShape,
  CardVariant,
  CategoryStyle,
  CornerStyle,
  HeaderAlign,
  HeaderStyle,
  LogoSize,
  Palette,
  ThemeFont,
} from '../../domain/theme';

// Catálogo cerrado: cualquier valor fuera de la lista responde 400 con el formato del ValidationPipe.
// Los cinco campos de siempre son obligatorios; las formas, el encabezado y el título son
// opcionales para no romper a los clientes viejos: si faltan se conserva el borrador actual.
export class UpdateThemeDto {
  @IsIn(PALETTES)
  palette: Palette;

  @IsIn(THEME_FONTS)
  font: ThemeFont;

  @IsIn(CATEGORY_STYLES)
  categoryStyle: CategoryStyle;

  @IsIn(CARD_VARIANTS)
  cardVariant: CardVariant;

  @IsIn(BACKGROUND_TYPES)
  backgroundType: BackgroundType;

  @IsOptional()
  @IsIn(BUTTON_SHAPES)
  buttonShape?: ButtonShape;

  @IsOptional()
  @IsIn(CORNER_STYLES)
  cornerStyle?: CornerStyle;

  @IsOptional()
  @IsIn(HEADER_ALIGNS)
  headerAlign?: HeaderAlign;

  @IsOptional()
  @IsIn(LOGO_SIZES)
  logoSize?: LogoSize;

  @IsOptional()
  @IsIn(HEADER_STYLES)
  headerStyle?: HeaderStyle;

  @IsOptional()
  @IsBoolean()
  showPreviousPrice?: boolean;

  // El título es libre pero acotado: más de 40 caracteres crudos responde 400; al leer,
  // normalizeTheme colapsa el espaciado, quita los caracteres de control y trunca.
  @IsOptional()
  @IsString()
  @MaxLength(MAX_THEME_TITLE_LENGTH)
  title?: string;
}
