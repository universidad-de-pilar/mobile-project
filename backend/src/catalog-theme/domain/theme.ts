export const PALETTES = [
  'classic',
  'ocean',
  'berry',
  'violet',
  'sand',
  'forest',
  'indigo',
  'slate',
] as const;
export type Palette = (typeof PALETTES)[number];

export const THEME_FONTS = ['classic', 'sans', 'serif', 'rounded'] as const;
export type ThemeFont = (typeof THEME_FONTS)[number];

export const CATEGORY_STYLES = ['chips', 'tabs'] as const;
export type CategoryStyle = (typeof CATEGORY_STYLES)[number];

export const CARD_VARIANTS = ['row', 'large', 'compact', 'grid'] as const;
export type CardVariant = (typeof CARD_VARIANTS)[number];

export const BACKGROUND_TYPES = ['color', 'image'] as const;
export type BackgroundType = (typeof BACKGROUND_TYPES)[number];

export const BUTTON_SHAPES = ['rounded', 'pill', 'square'] as const;
export type ButtonShape = (typeof BUTTON_SHAPES)[number];

export const CORNER_STYLES = ['soft', 'marked', 'square'] as const;
export type CornerStyle = (typeof CORNER_STYLES)[number];

export const HEADER_ALIGNS = ['left', 'center'] as const;
export type HeaderAlign = (typeof HEADER_ALIGNS)[number];

export const LOGO_SIZES = ['small', 'large'] as const;
export type LogoSize = (typeof LOGO_SIZES)[number];

export const HEADER_STYLES = ['integrated', 'separate'] as const;
export type HeaderStyle = (typeof HEADER_STYLES)[number];

export const THEME_PLACES = ['logo', 'banner', 'background'] as const;
export type ThemeImagePlace = (typeof THEME_PLACES)[number];

export interface ThemeImages {
  logo: string | null;
  banner: string | null;
  background: string | null;
}

export interface Theme {
  palette: Palette;
  font: ThemeFont;
  categoryStyle: CategoryStyle;
  cardVariant: CardVariant;
  backgroundType: BackgroundType;
  buttonShape: ButtonShape;
  cornerStyle: CornerStyle;
  headerAlign: HeaderAlign;
  logoSize: LogoSize;
  headerStyle: HeaderStyle;
  showPreviousPrice: boolean;
  title: string;
  images: ThemeImages;
}

export const DEFAULT_THEME_TITLE = '¿Qué vas a pedir?';
export const MAX_THEME_TITLE_LENGTH = 40;

export const DEFAULT_THEME: Theme = {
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

// El título es el único texto libre: se quitan los caracteres de control (salvo tab y
// saltos, que cuentan como espacio) e invisibles, se colapsa el espaciado y se corta en MAX_THEME_TITLE_LENGTH; vacío (o que no es
// texto) es el default.
export const normalizeTitle = (raw: unknown): string => {
  if (typeof raw !== 'string') {
    return DEFAULT_THEME_TITLE;
  }
  const collapsed = raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (collapsed.length === 0) {
    return DEFAULT_THEME_TITLE;
  }
  if (collapsed.length <= MAX_THEME_TITLE_LENGTH) {
    return collapsed;
  }
  // Cortar por unidades UTF-16 sin partir un par sustituto (un emoji no queda roto).
  const last = collapsed.charCodeAt(MAX_THEME_TITLE_LENGTH - 1);
  const cut =
    last >= 0xd800 && last <= 0xdbff
      ? collapsed.slice(0, MAX_THEME_TITLE_LENGTH - 1)
      : collapsed.slice(0, MAX_THEME_TITLE_LENGTH);
  return cut.trim();
};

const oneOf = <T extends string>(
  values: readonly T[],
  value: unknown,
  fallback: T,
): T =>
  typeof value === 'string' && (values as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

const imagePath = (value: unknown) =>
  typeof value === 'string' && value.length > 0 ? value : null;

// Un valor desconocido o una columna parcial cae al default por campo, nunca rompe el catálogo.
export const normalizeTheme = (raw: unknown): Theme => {
  const value =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const images =
    value.images && typeof value.images === 'object'
      ? (value.images as Record<string, unknown>)
      : {};
  return {
    palette: oneOf(PALETTES, value.palette, DEFAULT_THEME.palette),
    font: oneOf(THEME_FONTS, value.font, DEFAULT_THEME.font),
    categoryStyle: oneOf(
      CATEGORY_STYLES,
      value.categoryStyle,
      DEFAULT_THEME.categoryStyle,
    ),
    cardVariant: oneOf(
      CARD_VARIANTS,
      value.cardVariant,
      DEFAULT_THEME.cardVariant,
    ),
    backgroundType: oneOf(
      BACKGROUND_TYPES,
      value.backgroundType,
      DEFAULT_THEME.backgroundType,
    ),
    buttonShape: oneOf(
      BUTTON_SHAPES,
      value.buttonShape,
      DEFAULT_THEME.buttonShape,
    ),
    cornerStyle: oneOf(
      CORNER_STYLES,
      value.cornerStyle,
      DEFAULT_THEME.cornerStyle,
    ),
    headerAlign: oneOf(
      HEADER_ALIGNS,
      value.headerAlign,
      DEFAULT_THEME.headerAlign,
    ),
    logoSize: oneOf(LOGO_SIZES, value.logoSize, DEFAULT_THEME.logoSize),
    headerStyle: oneOf(
      HEADER_STYLES,
      value.headerStyle,
      DEFAULT_THEME.headerStyle,
    ),
    showPreviousPrice:
      typeof value.showPreviousPrice === 'boolean'
        ? value.showPreviousPrice
        : DEFAULT_THEME.showPreviousPrice,
    title: normalizeTitle(value.title),
    images: {
      logo: imagePath(images.logo),
      banner: imagePath(images.banner),
      background: imagePath(images.background),
    },
  };
};

export const themeEquals = (a: Theme, b: Theme): boolean =>
  a.palette === b.palette &&
  a.font === b.font &&
  a.categoryStyle === b.categoryStyle &&
  a.cardVariant === b.cardVariant &&
  a.backgroundType === b.backgroundType &&
  a.buttonShape === b.buttonShape &&
  a.cornerStyle === b.cornerStyle &&
  a.headerAlign === b.headerAlign &&
  a.logoSize === b.logoSize &&
  a.headerStyle === b.headerStyle &&
  a.showPreviousPrice === b.showPreviousPrice &&
  a.title === b.title &&
  THEME_PLACES.every((place) => a.images[place] === b.images[place]);

// Rutas guardadas en la base que un tema referencia; sirven para borrar los archivos que quedaron sueltos.
export const themeImagePaths = (theme: Theme | null): string[] =>
  theme
    ? THEME_PLACES.map((place) => theme.images[place]).filter(
        (path): path is string => path !== null,
      )
    : [];

// Rutas string de `images` tal como estaban guardadas. A diferencia de themeImagePaths incluye
// lugares que ya no pertenecen al contrato (una `cover` vieja), para poder borrar sus archivos.
export const rawThemeImagePaths = (raw: unknown): string[] => {
  const value =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const images =
    value.images && typeof value.images === 'object'
      ? (value.images as Record<string, unknown>)
      : {};
  return Object.values(images).filter(
    (path): path is string => typeof path === 'string' && path.length > 0,
  );
};

const mediaUrl = (path: string | null) => (path ? `/media/${path}` : null);

export const toThemeUrls = (theme: Theme): Theme => ({
  ...theme,
  images: {
    logo: mediaUrl(theme.images.logo),
    banner: mediaUrl(theme.images.banner),
    background: mediaUrl(theme.images.background),
  },
});

// El catálogo público solo expone el tema publicado; sin publicar no hay tema propio.
// Se normaliza también acá para que un JSON viejo guardado resuelva al contrato actual.
export const toPublicTheme = (theme: Theme | null): Theme | null =>
  theme ? toThemeUrls(normalizeTheme(theme)) : null;

export interface AdminThemeResponse {
  draft: Theme;
  published: Theme | null;
  dirty: boolean;
}

export const toAdminThemeResponse = (
  draft: Theme | null,
  published: Theme | null,
): AdminThemeResponse => {
  const resolvedDraft = normalizeTheme(draft);
  const resolvedPublished = published ? normalizeTheme(published) : null;
  return {
    draft: toThemeUrls(resolvedDraft),
    published: resolvedPublished ? toThemeUrls(resolvedPublished) : null,
    // draft NULL y published NULL son ambos el default: no hay cambios pendientes.
    dirty: !themeEquals(resolvedDraft, resolvedPublished ?? DEFAULT_THEME),
  };
};
