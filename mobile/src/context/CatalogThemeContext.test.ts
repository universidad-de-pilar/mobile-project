import { Colors, Fonts } from '@/components/ui/mostrador/tokens';
import { FALLBACK_CATALOG_TOKENS, NEUTRAL_CATALOG_TOKENS, themeCatalogTokens } from '@/context/CatalogThemeContext';
import { DEFAULT_THEME, PALETTES, THEME_STATUS } from '@/lib/theme';

// Garantía del paquete: fuera del provider, tokens.ts EXACTOS (backoffice y reproductor sin cambios).
describe('fallback tokens fuera del provider', () => {
  it('maps every color to the current tokens.ts value', () => {
    expect(FALLBACK_CATALOG_TOKENS.colors).toEqual({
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
      successText: Colors.success,
      danger: Colors.danger,
      dangerSoft: Colors.dangerSoft,
      dangerText: Colors.danger,
    });
  });

  it('keeps the current font stack', () => {
    expect(FALLBACK_CATALOG_TOKENS.fonts).toEqual({
      title: Fonts.title,
      subtitle: Fonts.subtitle,
      body: Fonts.body,
      medium: Fonts.medium,
      bold: Fonts.bold,
    });
  });
});

describe('themed tokens', () => {
  it('a null or default theme resolves the classic palette', () => {
    const tokens = themeCatalogTokens(DEFAULT_THEME);
    expect(tokens.colors.cta).toBe(PALETTES.classic.accentText);
    expect(tokens.colors.whatsapp).toBe(THEME_STATUS.whatsappStrong);
    expect(tokens.fonts.title).toBe(Fonts.title);
  });

  it('the sans font renders titles with DM Sans bold', () => {
    const tokens = themeCatalogTokens({ ...DEFAULT_THEME, font: 'sans' });
    expect(tokens.fonts.title).toBe(Fonts.bold);
    expect(tokens.fonts.body).toBe(Fonts.body);
  });

  it('each palette drives its own tokens', () => {
    for (const key of Object.keys(PALETTES) as (keyof typeof PALETTES)[]) {
      const tokens = themeCatalogTokens({ ...DEFAULT_THEME, palette: key });
      expect(tokens.colors.bg).toBe(PALETTES[key].bg);
      expect(tokens.colors.cta).toBe(PALETTES[key].accentText);
    }
  });
});

describe('shapes', () => {
  it('fallback shapes are exactly the current radii (backoffice and player unchanged)', () => {
    expect(FALLBACK_CATALOG_TOKENS.shapes).toEqual({
      button: 14,
      chip: 999,
      stepper: 999,
      add: 999,
      card: 18,
      cardImage: 12,
      headerLogo: 12,
      sheet: 18,
      category: 12,
      feedback: 14,
    });
  });

  it('the default theme resolves the same shapes as the fallback', () => {
    expect(themeCatalogTokens(DEFAULT_THEME).shapes).toEqual(FALLBACK_CATALOG_TOKENS.shapes);
  });

  it('shapes follow the two axes', () => {
    const tokens = themeCatalogTokens({ ...DEFAULT_THEME, buttonShape: 'square', cornerStyle: 'marked' });
    expect(tokens.shapes).toMatchObject({ button: 8, chip: 8, stepper: 8, add: 8, card: 24, cardImage: 14, feedback: 20 });
  });
});

describe('fonts of the new families', () => {
  it('serif is Lora (700 title, 600 subtitle, 400 body, 500 medium, 700 bold)', () => {
    expect(themeCatalogTokens({ ...DEFAULT_THEME, font: 'serif' }).fonts).toEqual({
      title: 'Lora_700Bold',
      subtitle: 'Lora_600SemiBold',
      body: 'Lora_400Regular',
      medium: 'Lora_500Medium',
      bold: 'Lora_700Bold',
    });
  });

  it('rounded is Nunito (800 title, 700 subtitle, 400 body, 600 medium, 700 bold)', () => {
    expect(themeCatalogTokens({ ...DEFAULT_THEME, font: 'rounded' }).fonts).toEqual({
      title: 'Nunito_800ExtraBold',
      subtitle: 'Nunito_700Bold',
      body: 'Nunito_400Regular',
      medium: 'Nunito_600SemiBold',
      bold: 'Nunito_700Bold',
    });
  });

  it('a lazy font that is not ready yet renders with the classic set', () => {
    expect(themeCatalogTokens({ ...DEFAULT_THEME, font: 'serif' }, 'loading').fonts).toEqual(FALLBACK_CATALOG_TOKENS.fonts);
    expect(themeCatalogTokens({ ...DEFAULT_THEME, font: 'rounded' }, 'fallback').fonts).toEqual(FALLBACK_CATALOG_TOKENS.fonts);
  });
});

describe('neutral first-paint tokens', () => {
  it('are fixed greys, not the default theme palette', () => {
    expect(NEUTRAL_CATALOG_TOKENS.colors).toMatchObject({
      ink: '#1C1917',
      accent: '#78716C',
      accentSoft: '#F5F5F4',
      bg: '#FAFAFA',
      surface: '#FFFFFF',
      muted: '#6B6560',
      border: '#E7E5E4',
      subtle: '#F5F5F4',
    });
    expect(NEUTRAL_CATALOG_TOKENS.colors.bg).not.toBe(PALETTES.classic.bg);
  });
});
