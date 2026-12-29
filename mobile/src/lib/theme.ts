// Catálogo cerrado del tema del catálogo público. Contrato compartido con el backend:
// valores fuera de estas listas se rechazan en el servidor y caen al default en el cliente.

export const THEME_PALETTES = ['classic', 'ocean', 'berry', 'violet', 'sand', 'forest', 'indigo', 'slate'] as const;
export type ThemePalette = (typeof THEME_PALETTES)[number];

export const THEME_FONTS = ['classic', 'sans', 'serif', 'rounded'] as const;
export type ThemeFont = (typeof THEME_FONTS)[number];

export const THEME_CATEGORY_STYLES = ['chips', 'tabs'] as const;
export type ThemeCategoryStyle = (typeof THEME_CATEGORY_STYLES)[number];

export const THEME_CARD_VARIANTS = ['row', 'large', 'compact', 'grid'] as const;
export type ThemeCardVariant = (typeof THEME_CARD_VARIANTS)[number];

export const THEME_BACKGROUND_TYPES = ['color', 'image'] as const;
export type ThemeBackgroundType = (typeof THEME_BACKGROUND_TYPES)[number];

export const THEME_BUTTON_SHAPES = ['rounded', 'pill', 'square'] as const;
export type ThemeButtonShape = (typeof THEME_BUTTON_SHAPES)[number];

export const THEME_CORNER_STYLES = ['soft', 'marked', 'square'] as const;
export type ThemeCornerStyle = (typeof THEME_CORNER_STYLES)[number];

export const THEME_HEADER_ALIGNS = ['left', 'center'] as const;
export type ThemeHeaderAlign = (typeof THEME_HEADER_ALIGNS)[number];

export const THEME_LOGO_SIZES = ['small', 'large'] as const;
export type ThemeLogoSize = (typeof THEME_LOGO_SIZES)[number];

export const THEME_HEADER_STYLES = ['integrated', 'separate'] as const;
export type ThemeHeaderStyle = (typeof THEME_HEADER_STYLES)[number];

export const THEME_PLACES = ['logo', 'banner', 'background'] as const;
export type ThemePlace = (typeof THEME_PLACES)[number];

export type ThemeImages = Record<ThemePlace, string | null>;

/** Valores del borrador que viajan por JSON (sin imágenes). */
export type ThemeDraftValues = Pick<
  ThemeSpec,
  | 'palette'
  | 'font'
  | 'categoryStyle'
  | 'cardVariant'
  | 'backgroundType'
  | 'buttonShape'
  | 'cornerStyle'
  | 'headerAlign'
  | 'logoSize'
  | 'headerStyle'
  | 'showPreviousPrice'
  | 'title'
>;

export type ThemeSpec = {
  palette: ThemePalette;
  font: ThemeFont;
  categoryStyle: ThemeCategoryStyle;
  cardVariant: ThemeCardVariant;
  backgroundType: ThemeBackgroundType;
  buttonShape: ThemeButtonShape;
  cornerStyle: ThemeCornerStyle;
  headerAlign: ThemeHeaderAlign;
  logoSize: ThemeLogoSize;
  headerStyle: ThemeHeaderStyle;
  showPreviousPrice: boolean;
  title: string;
  images: ThemeImages;
};

export const DEFAULT_THEME_TITLE = '¿Qué vas a pedir?';
export const MAX_THEME_TITLE_LENGTH = 40;

// Sin fila o sin campo => default en ambas versiones.
export const DEFAULT_THEME: ThemeSpec = {
  palette: 'classic',
  font: 'classic',
  categoryStyle: 'chips',
  cardVariant: 'row',
  backgroundType: 'color',
  buttonShape: 'rounded',
  cornerStyle: 'soft',
  headerAlign: 'left',
  logoSize: 'small',
  headerStyle: 'integrated',
  showPreviousPrice: false,
  title: DEFAULT_THEME_TITLE,
  images: { logo: null, banner: null, background: null },
};

// Velo de la portada integrada: degradado negro, transparente arriba y más oscuro al pie.
// `at` es la posición vertical (0 = borde superior, 1 = borde inferior).
export const COVER_SCRIM_STOPS = [
  { at: 0.2, opacity: 0 },
  { at: 0.49, opacity: 0.58 },
  { at: 1, opacity: 0.8 },
] as const;
export const COVER_SCRIM_GRADIENT = `linear-gradient(to bottom, ${COVER_SCRIM_STOPS.map(
  (stop) => `rgba(0, 0, 0, ${stop.opacity}) ${stop.at * 100}%`,
).join(', ')})`;
export const COVER_TEXT = '#FFFFFF';
// Con una portada de 250 dp, el título de 3 líneas más largo empieza cerca del 49,6% de la altura.
export const COVER_TEXT_RATIO_START = 0.49;

/** Opacidad negra efectiva del velo en una posición vertical (0 = arriba, 1 = abajo). */
export function coverScrimOpacityAt(ratioFromTop: number): number {
  const next = COVER_SCRIM_STOPS.findIndex((stop) => ratioFromTop <= stop.at);
  if (next === 0) return COVER_SCRIM_STOPS[0].opacity;
  if (next === -1) return COVER_SCRIM_STOPS[COVER_SCRIM_STOPS.length - 1].opacity;
  const from = COVER_SCRIM_STOPS[next - 1];
  const to = COVER_SCRIM_STOPS[next];
  return from.opacity + ((ratioFromTop - from.at) / (to.at - from.at)) * (to.opacity - from.opacity);
}

/**
 * Misma regla que normalizeTitle del backend (domain/theme.ts): quita control
 * e invisibles, colapsa el espaciado, corta en 40 sin partir un par
 * sustituto UTF-16; vacío o no-texto => título por defecto.
 */
export function normalizeTitle(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_THEME_TITLE;
  const collapsed = raw
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (collapsed.length === 0) return DEFAULT_THEME_TITLE;
  if (collapsed.length <= MAX_THEME_TITLE_LENGTH) return collapsed;
  const last = collapsed.charCodeAt(MAX_THEME_TITLE_LENGTH - 1);
  const cut =
    last >= 0xd800 && last <= 0xdbff
      ? collapsed.slice(0, MAX_THEME_TITLE_LENGTH - 1)
      : collapsed.slice(0, MAX_THEME_TITLE_LENGTH);
  return cut.trim();
}

/** Radios por componente según el eje "Botones y chips" (buttonShape). */
export type ButtonShapeRadii = { button: number; chip: number; stepper: number; add: number };
export const BUTTON_SHAPES: Record<ThemeButtonShape, ButtonShapeRadii> = {
  rounded: { button: 14, chip: 999, stepper: 999, add: 999 },
  pill: { button: 999, chip: 999, stepper: 999, add: 999 },
  square: { button: 8, chip: 8, stepper: 8, add: 8 },
};

/** Radios por superficie según el eje "Esquinas" (cornerStyle). */
export type CornerStyleRadii = {
  card: number;
  cardImage: number;
  headerLogo: number;
  sheet: number;
  category: number;
  feedback: number;
};
export const CORNER_STYLES: Record<ThemeCornerStyle, CornerStyleRadii> = {
  soft: { card: 18, cardImage: 12, headerLogo: 12, sheet: 18, category: 12, feedback: 14 },
  marked: { card: 24, cardImage: 14, headerLogo: 16, sheet: 24, category: 16, feedback: 20 },
  square: { card: 8, cardImage: 6, headerLogo: 8, sheet: 8, category: 8, feedback: 8 },
};

export type ThemeShapes = ButtonShapeRadii & CornerStyleRadii;

/** Radios resueltos del tema; con los defaults dan exactamente los radios actuales. */
export function themeShapes(theme: Pick<ThemeSpec, 'buttonShape' | 'cornerStyle'>): ThemeShapes {
  return { ...BUTTON_SHAPES[theme.buttonShape], ...CORNER_STYLES[theme.cornerStyle] };
}

/** Tamaño del logo del encabezado (dp). */
export const LOGO_DP: Record<ThemeLogoSize, number> = { small: 40, large: 64 };

/** Nueve tokens por paleta (aprobados con el look default). */
export type PaletteTokens = {
  ink: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  bg: string;
  surface: string;
  muted: string;
  border: string;
  subtle: string;
};

export const PALETTES: Record<ThemePalette, PaletteTokens> = {
  classic: {
    ink: '#1C1917', accent: '#EA580C', accentText: '#C2410C', accentSoft: '#FFEDD5',
    bg: '#FAF7F2', surface: '#FFFFFF', muted: '#6B6560', border: '#E7E5E4', subtle: '#F5F5F4',
  },
  ocean: {
    ink: '#0F172A', accent: '#2563EB', accentText: '#1D4ED8', accentSoft: '#DBEAFE',
    bg: '#F6F8FB', surface: '#FFFFFF', muted: '#475569', border: '#E2E8F0', subtle: '#F1F5F9',
  },
  berry: {
    ink: '#1F1A24', accent: '#E11D48', accentText: '#BE123C', accentSoft: '#FFE4E6',
    bg: '#FBF6F8', surface: '#FFFFFF', muted: '#5F5468', border: '#EFE6EB', subtle: '#F6EFF3',
  },
  violet: {
    ink: '#1E1B2E', accent: '#7C3AED', accentText: '#6D28D9', accentSoft: '#EDE9FE',
    bg: '#F8F7FC', surface: '#FFFFFF', muted: '#5B5670', border: '#E6E3F0', subtle: '#F1EFFA',
  },
  sand: {
    ink: '#292524', accent: '#B45309', accentText: '#92400E', accentSoft: '#FEF3C7',
    bg: '#FBF7F0', surface: '#FFFFFF', muted: '#57534E', border: '#E7E3DC', subtle: '#F5F1EA',
  },
  forest: {
    ink: '#1A2E1F', accent: '#059669', accentText: '#047857', accentSoft: '#D1FAE5',
    bg: '#F6FBF7', surface: '#FFFFFF', muted: '#4B5D52', border: '#E3ECE6', subtle: '#EFF5F1',
  },
  indigo: {
    ink: '#1E1B4B', accent: '#4F46E5', accentText: '#4338CA', accentSoft: '#E0E7FF',
    bg: '#F7F7FD', surface: '#FFFFFF', muted: '#4B4F6B', border: '#E3E4F3', subtle: '#EEEFFB',
  },
  slate: {
    ink: '#1E293B', accent: '#64748B', accentText: '#334155', accentSoft: '#E2E8F0',
    bg: '#F8FAFC', surface: '#FFFFFF', muted: '#475569', border: '#E2E8F0', subtle: '#F1F5F9',
  },
};

/**
 * Tokens fijos grises de la primera pintura: se usan mientras el tema publicado
 * todavía no llegó, para no mostrar el tema por defecto y cambiarlo después.
 */
export const NEUTRAL_PALETTE: PaletteTokens = {
  ink: '#1C1917', accent: '#78716C', accentText: '#57534E', accentSoft: '#F5F5F4',
  bg: '#FAFAFA', surface: '#FFFFFF', muted: '#6B6560', border: '#E7E5E4', subtle: '#F5F5F4',
};

// Tokens de estado globales: no varían por paleta.
export const THEME_STATUS = {
  success: '#16A34A',
  successSoft: '#DCFCE7',
  successText: '#15803D',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  dangerText: '#B91C1C',
  whatsapp: '#25D366',
  whatsappStrong: '#1B7A3D',
} as const;

export type ThemePlaceSpec = {
  label: string;
  /** Proporción del recorte (ancho / alto). */
  ratio: number;
  /** Proporción tal como se muestra en la UI (coincide editor y recortador). */
  ratioLabel: string;
  /** Medidas exactas a las que el servidor redimensiona (px). */
  width: number;
  height: number;
  /** Calidad WebP con la que guarda el servidor (informativa). */
  quality: number;
  /** Alto máximo en el catálogo (dp); null = cubre la pantalla. */
  maxHeightDp: number | null;
};

export const THEME_IMAGE_PLACES: Record<ThemePlace, ThemePlaceSpec> = {
  logo: { label: 'Logo', ratio: 1, ratioLabel: '1:1', width: 256, height: 256, quality: 80, maxHeightDp: 40 },
  banner: { label: 'Banner', ratio: 3, ratioLabel: '3:1', width: 1500, height: 500, quality: 78, maxHeightDp: 160 },
  background: { label: 'Fondo', ratio: 9 / 16, ratioLabel: '9:16', width: 720, height: 1280, quality: 70, maxHeightDp: null },
};

/** Formato con el que el recortador exporta cada lugar: PNG preserva transparencia del logo. */
export function themeExportFormat(place: ThemePlace): 'png' | 'jpeg' {
  return place === 'logo' ? 'png' : 'jpeg';
}

// Etiquetas en español para el editor del backoffice.
export const THEME_PALETTE_LABELS: Record<ThemePalette, string> = {
  classic: 'Clásica',
  ocean: 'Océano',
  berry: 'Berries',
  violet: 'Violeta',
  sand: 'Arena',
  forest: 'Bosque',
  indigo: 'Índigo',
  slate: 'Grafito',
};

export const THEME_FONT_LABELS: Record<ThemeFont, string> = {
  classic: 'Clásica',
  sans: 'Sans',
  serif: 'Serif',
  rounded: 'Redondeada',
};

export const THEME_BUTTON_SHAPE_LABELS: Record<ThemeButtonShape, string> = {
  rounded: 'Redondeado',
  pill: 'Pastilla',
  square: 'Recto',
};

export const THEME_CORNER_LABELS: Record<ThemeCornerStyle, string> = {
  soft: 'Suaves',
  marked: 'Marcadas',
  square: 'Rectas',
};

export const THEME_HEADER_ALIGN_LABELS: Record<ThemeHeaderAlign, string> = {
  left: 'Izquierda',
  center: 'Centrada',
};

export const THEME_LOGO_SIZE_LABELS: Record<ThemeLogoSize, string> = {
  small: 'Chico',
  large: 'Grande',
};

export const THEME_CATEGORY_LABELS: Record<ThemeCategoryStyle, string> = {
  chips: 'Chips',
  tabs: 'Pestañas',
};

export const THEME_HEADER_STYLE_LABELS: Record<ThemeHeaderStyle, string> = {
  integrated: 'Portada',
  separate: 'Separado',
};

export const THEME_CARD_LABELS: Record<ThemeCardVariant, string> = {
  row: 'Fila',
  large: 'Grande',
  compact: 'Compacta',
  grid: 'Grilla',
};

export const THEME_BACKGROUND_LABELS: Record<ThemeBackgroundType, string> = {
  color: 'Color de paleta',
  image: 'Imagen',
};

function oneOf<T extends string>(values: readonly T[], raw: unknown, fallback: T): T {
  return typeof raw === 'string' && (values as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

function resolveImages(raw: unknown): ThemeImages {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const path = (key: ThemePlace) => (typeof obj[key] === 'string' ? (obj[key] as string) : null);
  return { logo: path('logo'), banner: path('banner'), background: path('background') };
}

/**
 * Normaliza el JSON del tema tal como llega por HTTP: null, parcial o con
 * valores desconocidos cae campo por campo al default. Nunca lanza.
 */
export function resolveTheme(raw: unknown): ThemeSpec {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    palette: oneOf(THEME_PALETTES, obj.palette, DEFAULT_THEME.palette),
    font: oneOf(THEME_FONTS, obj.font, DEFAULT_THEME.font),
    categoryStyle: oneOf(THEME_CATEGORY_STYLES, obj.categoryStyle, DEFAULT_THEME.categoryStyle),
    cardVariant: oneOf(THEME_CARD_VARIANTS, obj.cardVariant, DEFAULT_THEME.cardVariant),
    backgroundType: oneOf(THEME_BACKGROUND_TYPES, obj.backgroundType, DEFAULT_THEME.backgroundType),
    buttonShape: oneOf(THEME_BUTTON_SHAPES, obj.buttonShape, DEFAULT_THEME.buttonShape),
    cornerStyle: oneOf(THEME_CORNER_STYLES, obj.cornerStyle, DEFAULT_THEME.cornerStyle),
    headerAlign: oneOf(THEME_HEADER_ALIGNS, obj.headerAlign, DEFAULT_THEME.headerAlign),
    logoSize: oneOf(THEME_LOGO_SIZES, obj.logoSize, DEFAULT_THEME.logoSize),
    headerStyle: oneOf(THEME_HEADER_STYLES, obj.headerStyle, DEFAULT_THEME.headerStyle),
    showPreviousPrice:
      typeof obj.showPreviousPrice === 'boolean' ? obj.showPreviousPrice : DEFAULT_THEME.showPreviousPrice,
    title: normalizeTitle(obj.title),
    images: resolveImages(obj.images),
  };
}

export type ThemeContrastPair = { fg: string; bg: string; min: number; label: string };

/**
 * Pares texto/fondo que el catálogo temático usa con cada paleta.
 * Texto >= 4.5 (AA); íconos y controles >= 3. El test recorre todos.
 */
export function themeContrastPairs(palette: ThemePalette): ThemeContrastPair[] {
  return paletteContrastPairs(PALETTES[palette]);
}

/** Mismos pares sobre unos tokens cualquiera (también los grises de la primera pintura). */
export function paletteContrastPairs(p: PaletteTokens): ThemeContrastPair[] {
  return [
    { fg: p.ink, bg: p.bg, min: 4.5, label: 'texto sobre fondo' },
    { fg: p.ink, bg: p.surface, min: 4.5, label: 'texto sobre tarjeta' },
    { fg: p.ink, bg: p.subtle, min: 4.5, label: 'texto sobre sutil' },
    { fg: p.muted, bg: p.bg, min: 4.5, label: 'texto secundario sobre fondo' },
    { fg: p.muted, bg: p.surface, min: 4.5, label: 'texto secundario sobre tarjeta' },
    { fg: p.muted, bg: p.subtle, min: 4.5, label: 'texto secundario sobre sutil' },
    { fg: p.accentText, bg: p.surface, min: 4.5, label: 'precio sobre tarjeta' },
    { fg: p.surface, bg: p.accentText, min: 4.5, label: 'etiqueta del botón primario' },
    { fg: p.accentText, bg: p.accentSoft, min: 4.5, label: 'categoría activa (lista o grilla)' },
    { fg: p.surface, bg: p.ink, min: 4.5, label: 'chip activo' },
    { fg: p.surface, bg: THEME_STATUS.whatsappStrong, min: 4.5, label: 'botón de WhatsApp' },
    { fg: THEME_STATUS.successText, bg: THEME_STATUS.successSoft, min: 4.5, label: 'badge de éxito' },
    { fg: THEME_STATUS.dangerText, bg: THEME_STATUS.dangerSoft, min: 4.5, label: 'alerta de error' },
    { fg: THEME_STATUS.dangerText, bg: p.bg, min: 4.5, label: 'texto de error sobre fondo' },
    { fg: p.muted, bg: p.border, min: 3, label: 'control deshabilitado' },
    { fg: p.accent, bg: p.surface, min: 3, label: 'ícono de marca sobre tarjeta' },
    { fg: p.accent, bg: p.bg, min: 3, label: 'ícono de marca sobre fondo' },
    { fg: p.accent, bg: p.accentSoft, min: 3, label: 'ícono de marca sobre acento suave' },
  ];
}
