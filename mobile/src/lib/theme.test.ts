import {
  BUTTON_SHAPES,
  CORNER_STYLES,
  DEFAULT_THEME,
  DEFAULT_THEME_TITLE,
  LOGO_DP,
  MAX_THEME_TITLE_LENGTH,
  PALETTES,
  THEME_BUTTON_SHAPES,
  THEME_CARD_VARIANTS,
  THEME_CORNER_STYLES,
  THEME_FONTS,
  THEME_CATEGORY_STYLES,
  THEME_HEADER_ALIGNS,
  THEME_HEADER_STYLES,
  THEME_IMAGE_PLACES,
  THEME_LOGO_SIZES,
  THEME_PLACES,
  THEME_PALETTES,
  normalizeTitle,
  resolveTheme,
  themeExportFormat,
  themeShapes,
} from '@/lib/theme';

describe('resolveTheme', () => {
  it('falls back to the default theme on null or non-object input', () => {
    expect(resolveTheme(null)).toEqual(DEFAULT_THEME);
    expect(resolveTheme(undefined)).toEqual(DEFAULT_THEME);
    expect(resolveTheme('classic')).toEqual(DEFAULT_THEME);
    expect(resolveTheme(42)).toEqual(DEFAULT_THEME);
  });

  it('fills defaults for a partial theme, keeping the valid values', () => {
    const resolved = resolveTheme({ palette: 'ocean', images: { logo: 't/themes/a.webp' } });
    expect(resolved).toEqual({
      ...DEFAULT_THEME,
      palette: 'ocean',
      images: { logo: 't/themes/a.webp', banner: null, background: null },
    });
  });

  it('replaces unknown values with the default ones', () => {
    const resolved = resolveTheme({
      palette: 'neon',
      font: 'comic',
      categoryStyle: 'tree',
      cardVariant: 'masonry',
      backgroundType: 'video',
      buttonShape: 'capsule',
      cornerStyle: 'sharp',
      headerAlign: 'right',
      logoSize: 'huge',
      title: 42,
      images: { logo: 5, banner: true, background: ['x'] },
    });
    expect(resolved).toEqual(DEFAULT_THEME);
  });

  it('ignores a stored cover: it is no longer a place in the contract', () => {
    expect(resolveTheme({ images: { cover: 't/themes/cover.webp' } })).toEqual(DEFAULT_THEME);
  });

  it('accepts every closed-catalog value untouched', () => {
    const full = {
      palette: 'violet',
      font: 'rounded',
      categoryStyle: 'tabs',
      cardVariant: 'grid',
      backgroundType: 'image',
      buttonShape: 'pill',
      cornerStyle: 'marked',
      headerAlign: 'center',
      logoSize: 'large',
      headerStyle: 'separate',
      showPreviousPrice: true,
      title: 'Pedí acá',
      images: { logo: 'a.webp', banner: 'b.webp', background: 'd.webp' },
    };
    expect(resolveTheme(full)).toEqual(full);
  });

  it('reads legacy list and grid category styles as chips', () => {
    expect(resolveTheme({ categoryStyle: 'list' }).categoryStyle).toBe('chips');
    expect(resolveTheme({ categoryStyle: 'grid' }).categoryStyle).toBe('chips');
  });

  it('defaults headerStyle to integrated and showPreviousPrice to false', () => {
    const resolved = resolveTheme({ palette: 'ocean' });
    expect(resolved.headerStyle).toBe('integrated');
    expect(resolved.showPreviousPrice).toBe(false);
    expect(resolveTheme({ headerStyle: 'floating', showPreviousPrice: 'yes' })).toMatchObject({
      headerStyle: 'integrated',
      showPreviousPrice: false,
    });
  });
});

describe('closed theme catalog', () => {
  it('has the eight approved palettes with nine tokens each', () => {
    expect(THEME_PALETTES).toEqual(['classic', 'ocean', 'berry', 'violet', 'sand', 'forest', 'indigo', 'slate']);
    for (const key of THEME_PALETTES) {
      expect(Object.keys(PALETTES[key]).sort()).toEqual([
        'accent', 'accentSoft', 'accentText', 'bg', 'border', 'ink', 'muted', 'subtle', 'surface',
      ]);
    }
  });

  it('keeps the server image dimensions per place', () => {
    expect(THEME_IMAGE_PLACES.logo).toMatchObject({ ratio: 1, width: 256, height: 256 });
    expect(THEME_IMAGE_PLACES.banner).toMatchObject({ ratio: 3, width: 1500, height: 500 });
    expect(THEME_IMAGE_PLACES.background).toMatchObject({ ratio: 9 / 16, width: 720, height: 1280 });
  });

  it('shows human ratio labels (editor y recortador consistentes)', () => {
    expect(THEME_IMAGE_PLACES.logo.ratioLabel).toBe('1:1');
    expect(THEME_IMAGE_PLACES.banner.ratioLabel).toBe('3:1');
    expect(THEME_IMAGE_PLACES.background.ratioLabel).toBe('9:16');
  });

  it('exports the logo as PNG (transparencia) and the rest as JPEG', () => {
    expect(themeExportFormat('logo')).toBe('png');
    expect(themeExportFormat('banner')).toBe('jpeg');
    expect(themeExportFormat('background')).toBe('jpeg');
    // Todos los lugares cubiertos por el catálogo cerrado.
    expect(THEME_PLACES).toHaveLength(3);
  });
});

describe('closed lists of the extended theme', () => {
  it('has the four fonts, four cards and the new axes', () => {
    expect(THEME_FONTS).toEqual(['classic', 'sans', 'serif', 'rounded']);
    expect(THEME_CARD_VARIANTS).toEqual(['row', 'large', 'compact', 'grid']);
    expect(THEME_BUTTON_SHAPES).toEqual(['rounded', 'pill', 'square']);
    expect(THEME_CORNER_STYLES).toEqual(['soft', 'marked', 'square']);
    expect(THEME_HEADER_ALIGNS).toEqual(['left', 'center']);
    expect(THEME_LOGO_SIZES).toEqual(['small', 'large']);
    expect(THEME_HEADER_STYLES).toEqual(['integrated', 'separate']);
    expect(THEME_CATEGORY_STYLES).toEqual(['chips', 'tabs']);
  });

  it('keeps the approved tokens of the new palettes', () => {
    expect(PALETTES.forest).toMatchObject({ accent: '#059669', accentText: '#047857', bg: '#F6FBF7' });
    expect(PALETTES.indigo).toMatchObject({ accent: '#4F46E5', accentText: '#4338CA', bg: '#F7F7FD' });
    expect(PALETTES.slate).toMatchObject({ accent: '#64748B', accentText: '#334155', bg: '#F8FAFC' });
  });
});

describe('resolveTheme with the new fields', () => {
  it('a theme saved without the new fields falls to their defaults', () => {
    const old = { palette: 'ocean', font: 'sans', categoryStyle: 'list', cardVariant: 'compact', backgroundType: 'color' };
    expect(resolveTheme(old)).toEqual({
      ...DEFAULT_THEME,
      palette: 'ocean',
      font: 'sans',
      categoryStyle: 'chips',
      cardVariant: 'compact',
    });
  });

  it('the defaults are the current look', () => {
    expect(DEFAULT_THEME).toMatchObject({
      buttonShape: 'rounded',
      cornerStyle: 'soft',
      headerAlign: 'left',
      logoSize: 'small',
      headerStyle: 'integrated',
      showPreviousPrice: false,
      title: '¿Qué vas a pedir?',
    });
  });

  it('truncates a stored title that is too long and cleans it', () => {
    expect(resolveTheme({ title: 'a'.repeat(MAX_THEME_TITLE_LENGTH + 12) }).title).toBe('a'.repeat(MAX_THEME_TITLE_LENGTH));
    expect(resolveTheme({ title: '  Hola \t mundo ' }).title).toBe('Hola mundo');
    expect(resolveTheme({ title: '   ' }).title).toBe(DEFAULT_THEME_TITLE);
  });
});

// Mismos casos que backend/test/catalog-theme/theme.spec.ts (describe normalizeTitle).
describe('normalizeTitle (same rule as the backend)', () => {
  it('collapses spaces, tabs and line breaks into a single space', () => {
    expect(normalizeTitle('  Pedí \t\t dos   empanadas \n y una pizza ')).toBe('Pedí dos empanadas y una pizza');
  });

  it('removes the remaining control characters', () => {
    expect(normalizeTitle('Ped\u0000í\u0007 online\u007f')).toBe('Pedí online');
  });

  it('removes control characters before collapsing: no double spaces', () => {
    expect(normalizeTitle('a \u0001 b')).toBe('a b');
  });

  it('removes invisibles (U+200B-U+200D, U+FEFF); a title made only of them is the default', () => {
    expect(normalizeTitle('Hol\u200ba\ufeff')).toBe('Hola');
    expect(normalizeTitle('\u200b\u200c\u200d\ufeff')).toBe(DEFAULT_THEME_TITLE);
    expect(normalizeTitle(' \u200b \u0001 ')).toBe(DEFAULT_THEME_TITLE);
  });

  it('empty, blank or non-text input returns the default', () => {
    for (const raw of ['', '   ', '\t\n', null, undefined, 42, {}]) {
      expect(normalizeTitle(raw)).toBe(DEFAULT_THEME_TITLE);
    }
  });

  it('accepts exactly 40 characters and truncates the rest', () => {
    const exact = 'x'.repeat(MAX_THEME_TITLE_LENGTH);
    const over = 'x'.repeat(MAX_THEME_TITLE_LENGTH + 1);
    expect(normalizeTitle(exact)).toBe(exact);
    expect(normalizeTitle(over)).toBe(exact);
    expect(normalizeTitle(over).length).toBe(MAX_THEME_TITLE_LENGTH);
  });

  it('leaves no trailing space after truncating', () => {
    const raw = `${'x'.repeat(MAX_THEME_TITLE_LENGTH - 1)} resto`;
    expect(normalizeTitle(raw)).toBe('x'.repeat(MAX_THEME_TITLE_LENGTH - 1));
  });

  it('does not split a surrogate pair when truncating an emoji', () => {
    const raw = `${'x'.repeat(MAX_THEME_TITLE_LENGTH - 1)}🍕`;
    const result = normalizeTitle(raw);
    expect(result).toBe('x'.repeat(MAX_THEME_TITLE_LENGTH - 1));
    expect(result).not.toContain('\ud83c');
  });

  it('keeps an emoji that fits entirely inside the limit', () => {
    const raw = `${'x'.repeat(MAX_THEME_TITLE_LENGTH - 2)}🍕`;
    expect(normalizeTitle(raw)).toBe(raw);
  });
});

describe('shape maps', () => {
  it('default shapes are exactly the current radii', () => {
    expect(themeShapes(DEFAULT_THEME)).toEqual({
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

  it('button shape table matches the approved radii', () => {
    expect(BUTTON_SHAPES.rounded).toEqual({ button: 14, chip: 999, stepper: 999, add: 999 });
    expect(BUTTON_SHAPES.pill).toEqual({ button: 999, chip: 999, stepper: 999, add: 999 });
    expect(BUTTON_SHAPES.square).toEqual({ button: 8, chip: 8, stepper: 8, add: 8 });
  });

  it('corner style table matches the approved radii', () => {
    expect(CORNER_STYLES.soft).toEqual({ card: 18, cardImage: 12, headerLogo: 12, sheet: 18, category: 12, feedback: 14 });
    expect(CORNER_STYLES.marked).toEqual({ card: 24, cardImage: 14, headerLogo: 16, sheet: 24, category: 16, feedback: 20 });
    expect(CORNER_STYLES.square).toEqual({ card: 8, cardImage: 6, headerLogo: 8, sheet: 8, category: 8, feedback: 8 });
  });

  it('covers every value of both axes and the logo sizes', () => {
    for (const shape of THEME_BUTTON_SHAPES) expect(BUTTON_SHAPES[shape]).toBeDefined();
    for (const corner of THEME_CORNER_STYLES) expect(CORNER_STYLES[corner]).toBeDefined();
    expect(LOGO_DP).toEqual({ small: 40, large: 64 });
  });
});