import { isLoaded } from 'expo-font';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { Colors, Fonts } from '@/components/ui/mostrador/tokens';
import { isLazyFont, startFontLoad, type FontStatus } from '@/lib/font-load';
import {
  DEFAULT_THEME,
  NEUTRAL_PALETTE,
  PALETTES,
  THEME_STATUS,
  themeShapes,
  type ThemeFont,
  type ThemeShapes,
  type ThemeSpec,
} from '@/lib/theme';
import { isThemeFontLoaded, loadThemeFont } from '@/lib/theme-font-sources';

/** Colores con los que se pinta el catálogo; `cta` es precio y botón primario. */
export type CatalogColors = {
  ink: string;
  accent: string;
  accentSoft: string;
  bg: string;
  surface: string;
  muted: string;
  border: string;
  subtle: string;
  /** Precio y fondo del botón primario; etiqueta `onCta` (surface en la práctica). */
  cta: string;
  onCta: string;
  whatsapp: string;
  success: string;
  successSoft: string;
  successText: string;
  danger: string;
  dangerSoft: string;
  dangerText: string;
};

export type CatalogFonts = {
  title: string;
  subtitle: string;
  body: string;
  medium: string;
  bold: string;
};

export type CatalogTokens = {
  colors: CatalogColors;
  fonts: CatalogFonts;
  /** Radios de botones, chips y superficies según los ejes de forma del tema. */
  shapes: ThemeShapes;
  /** Especificación resuelta (estilo de categorías, tarjeta, imágenes). */
  theme: ThemeSpec;
};

// classic: títulos Plus Jakarta + cuerpo DM Sans; sans: todo DM Sans;
// serif: Lora; rounded: Nunito (las dos últimas se cargan bajo demanda).
const FONT_SETS: Record<ThemeFont, CatalogFonts> = {
  classic: { title: Fonts.title, subtitle: Fonts.subtitle, body: Fonts.body, medium: Fonts.medium, bold: Fonts.bold },
  sans: { title: Fonts.bold, subtitle: Fonts.bold, body: Fonts.body, medium: Fonts.medium, bold: Fonts.bold },
  serif: {
    title: 'Lora_700Bold',
    subtitle: 'Lora_600SemiBold',
    body: 'Lora_400Regular',
    medium: 'Lora_500Medium',
    bold: 'Lora_700Bold',
  },
  rounded: {
    title: 'Nunito_800ExtraBold',
    subtitle: 'Nunito_700Bold',
    body: 'Nunito_400Regular',
    medium: 'Nunito_600SemiBold',
    bold: 'Nunito_700Bold',
  },
};

/**
 * Tokens EXACTOS de tokens.ts. Fuera del provider el hook devuelve esto, así el
 * backoffice y el reproductor se ven igual que antes de la personalización.
 */
export const FALLBACK_CATALOG_TOKENS: CatalogTokens = {
  colors: {
    ink: Colors.ink,
    accent: Colors.primary,
    accentSoft: Colors.primarySoft,
    bg: Colors.bg,
    surface: Colors.surface,
    muted: Colors.muted,
    border: Colors.border,
    subtle: Colors.subtle,
    cta: Colors.primary,
    onCta: Colors.surface,
    whatsapp: Colors.whatsapp,
    success: Colors.success,
    successSoft: Colors.successSoft,
    // Fuera del provider no existen variantes *Text: se conserva el look actual.
    successText: Colors.success,
    danger: Colors.danger,
    dangerSoft: Colors.dangerSoft,
    dangerText: Colors.danger,
  },
  fonts: FONT_SETS.classic,
  // Con los defaults, los radios resueltos son exactamente los actuales.
  shapes: themeShapes(DEFAULT_THEME),
  theme: DEFAULT_THEME,
};

function paletteColors(palette: typeof NEUTRAL_PALETTE): CatalogColors {
  return {
    ink: palette.ink,
    accent: palette.accent,
    accentSoft: palette.accentSoft,
    bg: palette.bg,
    surface: palette.surface,
    muted: palette.muted,
    border: palette.border,
    subtle: palette.subtle,
    cta: palette.accentText,
    onCta: palette.surface,
    whatsapp: THEME_STATUS.whatsappStrong,
    success: THEME_STATUS.success,
    successSoft: THEME_STATUS.successSoft,
    successText: THEME_STATUS.successText,
    danger: THEME_STATUS.danger,
    dangerSoft: THEME_STATUS.dangerSoft,
    dangerText: THEME_STATUS.dangerText,
  };
}

/** Tokens del catálogo temático: precio y botón primario usan accentText. */
export function themeCatalogTokens(theme: ThemeSpec, fontStatus: FontStatus = 'ready'): CatalogTokens {
  return {
    colors: paletteColors(PALETTES[theme.palette]),
    // Fuente lazy todavía sin cargar (o que falló): se usa la classic ya registrada.
    fonts: FONT_SETS[fontStatus === 'ready' ? theme.font : 'classic'],
    shapes: themeShapes(theme),
    theme,
  };
}

/**
 * Primera pintura: grises fijos, sin pasar por DEFAULT_THEME, mientras el tema
 * publicado no llegó. Evita ver el tema por defecto y que cambie al resolver.
 */
export const NEUTRAL_CATALOG_TOKENS: CatalogTokens = {
  colors: paletteColors(NEUTRAL_PALETTE),
  fonts: FONT_SETS.classic,
  shapes: themeShapes(DEFAULT_THEME),
  theme: DEFAULT_THEME,
};

/** Estado de la fuente del tema: classic/sans ya están; serif/rounded se descargan. */
function useThemeFontStatus(font: ThemeFont): FontStatus {
  const [result, setResult] = useState<{ font: ThemeFont; status: FontStatus } | null>(null);

  useEffect(() => {
    if (!isLazyFont(font) || isThemeFontLoaded(font, isLoaded)) return;
    return startFontLoad(
      () => loadThemeFont(font),
      (status) => setResult({ font, status }),
    );
  }, [font]);

  if (!isLazyFont(font) || isThemeFontLoaded(font, isLoaded)) return 'ready';
  return result?.font === font ? result.status : 'loading';
}

type CatalogThemeValue = { tokens: CatalogTokens; fontStatus: FontStatus };

const CatalogThemeContext = createContext<CatalogThemeValue | undefined>(undefined);

/**
 * Envuelve SOLO el subárbol del catálogo público y la vista previa del
 * backoffice. `theme` null => todavía no hay tema (tokens neutros); un tema
 * resuelto, incluido DEFAULT_THEME, pinta su paleta y carga su fuente.
 */
export function CatalogThemeProvider({ theme, children }: { theme: ThemeSpec | null; children: ReactNode }) {
  const fontStatus = useThemeFontStatus(theme?.font ?? 'classic');
  const value = useMemo<CatalogThemeValue>(
    () => ({ tokens: theme ? themeCatalogTokens(theme, fontStatus) : NEUTRAL_CATALOG_TOKENS, fontStatus }),
    [theme, fontStatus],
  );
  return <CatalogThemeContext.Provider value={value}>{children}</CatalogThemeContext.Provider>;
}

/** Tokens del catálogo: themed dentro del provider, tokens.ts exactos afuera. */
export function useCatalogTokens(): CatalogTokens {
  const ctx = useContext(CatalogThemeContext);
  return ctx ? ctx.tokens : FALLBACK_CATALOG_TOKENS;
}

/** Estado de carga de la fuente del tema; afuera del provider siempre listo. */
export function useCatalogFontStatus(): FontStatus {
  return useContext(CatalogThemeContext)?.fontStatus ?? 'ready';
}
