import {
  DEFAULT_THEME,
  DEFAULT_THEME_TITLE,
  MAX_THEME_TITLE_LENGTH,
  normalizeTheme,
  normalizeTitle,
  rawThemeImagePaths,
  themeEquals,
  themeImagePaths,
  toAdminThemeResponse,
  toPublicTheme,
} from 'src/catalog-theme/domain/theme';
import { parseThemePlace } from 'src/catalog-theme/domain/theme.errors';

const logo = 't1/themes/logo.webp';

describe('tema del catalogo publico', () => {
  it('normaliza null, un objeto vacio y valores desconocidos al default', () => {
    for (const raw of [
      null,
      undefined,
      {},
      'no-es-un-tema',
      { palette: 'neon', font: 7 },
    ]) {
      expect(normalizeTheme(raw)).toEqual(DEFAULT_THEME);
    }
  });

  it('conserva los valores validos y completa solo los que faltan', () => {
    expect(
      normalizeTheme({
        palette: 'berry',
        cardVariant: 'large',
        images: { logo },
      }),
    ).toEqual({
      ...DEFAULT_THEME,
      palette: 'berry',
      cardVariant: 'large',
      images: { ...DEFAULT_THEME.images, logo },
    });
  });

  it('ignora imagenes con valores que no son rutas de texto', () => {
    expect(
      normalizeTheme({ images: { logo: 42, banner: '', background: logo } })
        .images,
    ).toEqual({
      logo: null,
      banner: null,
      background: logo,
    });
  });

  it('ignora una portada guardada: cover ya no es un lugar del contrato', () => {
    expect(normalizeTheme({ images: { cover: logo } })).toEqual(DEFAULT_THEME);
  });

  it('acepta las paletas, fuentes y variantes de tarjeta nuevas', () => {
    for (const palette of ['forest', 'indigo', 'slate']) {
      expect(normalizeTheme({ palette }).palette).toBe(palette);
    }
    for (const font of ['serif', 'rounded']) {
      expect(normalizeTheme({ font }).font).toBe(font);
    }
    expect(normalizeTheme({ cardVariant: 'grid' }).cardVariant).toBe('grid');
  });

  it('acepta formas, encabezado y logo nuevos y completa el resto con el default', () => {
    expect(
      normalizeTheme({
        buttonShape: 'pill',
        cornerStyle: 'square',
        headerAlign: 'center',
        logoSize: 'large',
        title: '  Pedí   online ',
      }),
    ).toEqual({
      ...DEFAULT_THEME,
      buttonShape: 'pill',
      cornerStyle: 'square',
      headerAlign: 'center',
      logoSize: 'large',
      title: 'Pedí online',
    });
  });

  it('un tema guardado sin los campos nuevos cae al default campo por campo', () => {
    const legacy = {
      palette: 'ocean',
      font: 'sans',
      categoryStyle: 'list',
      cardVariant: 'compact',
      backgroundType: 'image',
      images: { logo, banner: null, background: null },
    };

    expect(normalizeTheme(legacy)).toEqual({
      ...DEFAULT_THEME,
      palette: 'ocean',
      font: 'sans',
      categoryStyle: 'chips',
      cardVariant: 'compact',
      backgroundType: 'image',
      images: { logo, banner: null, background: null },
    });
  });

  it('lee categoryStyle list y grid viejos como chips sin romper', () => {
    for (const categoryStyle of ['list', 'grid']) {
      expect(normalizeTheme({ categoryStyle }).categoryStyle).toBe('chips');
    }
  });

  it('acepta las categorias nuevas, headerStyle y showPreviousPrice', () => {
    expect(
      normalizeTheme({
        categoryStyle: 'tabs',
        headerStyle: 'separate',
        showPreviousPrice: true,
      }),
    ).toMatchObject({
      categoryStyle: 'tabs',
      headerStyle: 'separate',
      showPreviousPrice: true,
    });
  });

  it('descarta valores invalidos de los campos nuevos sin romper el tema', () => {
    const theme = normalizeTheme({
      buttonShape: 'capsule',
      cornerStyle: 'sharp',
      headerAlign: 'right',
      logoSize: 'huge',
      headerStyle: 'floating',
      showPreviousPrice: 'yes',
      title: 42,
    });

    expect(theme).toEqual(DEFAULT_THEME);
  });

  it('un borrador y un publicado viejos sin los campos nuevos no quedan dirty', () => {
    const legacy = {
      palette: 'ocean',
      font: 'sans',
      categoryStyle: 'grid',
      cardVariant: 'compact',
      backgroundType: 'color',
    };

    expect(
      toAdminThemeResponse(legacy as any, {
        ...legacy,
        categoryStyle: 'list',
      } as any).dirty,
    ).toBe(false);
  });

  it('trunca al leer un titulo guardado que supera el maximo', () => {
    const long = 'a'.repeat(MAX_THEME_TITLE_LENGTH + 12);

    expect(normalizeTheme({ title: long }).title).toBe(
      'a'.repeat(MAX_THEME_TITLE_LENGTH),
    );
  });

  it('compara las dos versiones por campo y por imagen', () => {
    const a = normalizeTheme({ palette: 'ocean' });
    expect(themeEquals(a, normalizeTheme({ palette: 'ocean' }))).toBe(true);
    expect(themeEquals(a, normalizeTheme({ palette: 'sand' }))).toBe(false);
    expect(themeEquals(a, { ...a, images: { ...a.images, logo } })).toBe(false);
  });

  it('themeEquals incluye los campos nuevos: cualquier diferencia marca dirty', () => {
    const base = normalizeTheme({ palette: 'ocean' });

    for (const change of [
      { buttonShape: 'pill' as const },
      { cornerStyle: 'marked' as const },
      { headerAlign: 'center' as const },
      { logoSize: 'large' as const },
      { headerStyle: 'separate' as const },
      { showPreviousPrice: true },
      { title: 'Pedí acá' },
    ]) {
      expect(themeEquals(base, normalizeTheme({ palette: 'ocean', ...change })))
        .toBe(false);
    }
  });

  it('lista solo las rutas de imagen presentes y no repite lugares vacios', () => {
    expect(themeImagePaths(null)).toEqual([]);
    expect(
      themeImagePaths(
        normalizeTheme({ images: { logo, background: 't1/themes/bg.webp' } }),
      ),
    ).toEqual([logo, 't1/themes/bg.webp']);
  });

  it('extrae las rutas guardadas aunque el lugar ya no exista en el contrato', () => {
    expect(rawThemeImagePaths(null)).toEqual([]);
    expect(
      rawThemeImagePaths({
        images: { logo, cover: 't1/themes/cover.webp', background: null },
      }),
    ).toEqual([logo, 't1/themes/cover.webp']);
  });

  it('dirty es false con draft y published nulos: ambos son el default', () => {
    expect(toAdminThemeResponse(null, null)).toEqual({
      draft: DEFAULT_THEME,
      published: null,
      dirty: false,
    });
  });

  it('dirty compara el borrador resuelto contra el publicado y expone URLs', () => {
    const draft = normalizeTheme({ palette: 'violet', images: { logo } });
    const published = normalizeTheme({ palette: 'violet' });

    expect(toAdminThemeResponse(draft, published)).toEqual({
      draft: { ...draft, images: { ...draft.images, logo: `/media/${logo}` } },
      published,
      dirty: true,
    });
    expect(toAdminThemeResponse(published, published).dirty).toBe(false);
  });

  it('el tema publico sin publicar es null y con publicar convierte las rutas en URL', () => {
    expect(toPublicTheme(null)).toBeNull();
    expect(
      toPublicTheme(normalizeTheme({ images: { logo } }))?.images.logo,
    ).toBe(`/media/${logo}`);
  });

  it('acepta solo los tres lugares de imagen y rechaza el resto con 400 INVALID_THEME_PLACE', () => {
    for (const place of ['logo', 'banner', 'background']) {
      expect(parseThemePlace(place)).toBe(place);
    }
    for (const place of ['cover', 'favicon', 'LOGO', '']) {
      const error: any = (() => {
        try {
          parseThemePlace(place);
        } catch (e) {
          return e;
        }
      })();
      expect(error.getResponse()).toMatchObject({
        statusCode: 400,
        code: 'INVALID_THEME_PLACE',
      });
    }
  });

  describe('normalizeTitle', () => {
    it('colapsa espacios, tabs y saltos de linea a un solo espacio', () => {
      expect(normalizeTitle('  Pedí \t\t dos   empanadas \n y una pizza ')).toBe(
        'Pedí dos empanadas y una pizza',
      );
    });

    it('quita los caracteres de control restantes', () => {
      expect(normalizeTitle('Ped\u0000í\u0007 online\u007f')).toBe(
        'Pedí online',
      );
    });

    it('quita control antes de colapsar: no deja espacios dobles', () => {
      expect(normalizeTitle('a \u0001 b')).toBe('a b');
    });

    it('quita invisibles (U+200B-U+200D, U+FEFF) y un título solo de ellos es el default', () => {
      expect(normalizeTitle('Hol\u200ba\ufeff')).toBe('Hola');
      expect(normalizeTitle('\u200b\u200c\u200d\ufeff')).toBe(
        DEFAULT_THEME_TITLE,
      );
      expect(normalizeTitle(' \u200b \u0001 ')).toBe(DEFAULT_THEME_TITLE);
    });

    it('vacío, solo espacios o un valor que no es texto devuelve el default', () => {
      for (const raw of ['', '   ', '\t\n', null, undefined, 42, {}]) {
        expect(normalizeTitle(raw)).toBe(DEFAULT_THEME_TITLE);
      }
    });

    it('acepta exactamente 40 caracteres y trunca el resto', () => {
      const exact = 'x'.repeat(MAX_THEME_TITLE_LENGTH);
      const over = 'x'.repeat(MAX_THEME_TITLE_LENGTH + 1);

      expect(normalizeTitle(exact)).toBe(exact);
      expect(normalizeTitle(over)).toBe(exact);
      expect(normalizeTitle(over).length).toBe(MAX_THEME_TITLE_LENGTH);
    });

    it('no deja un espacio al final despues de truncar', () => {
      const raw = `${'x'.repeat(MAX_THEME_TITLE_LENGTH - 1)} resto`;

      expect(normalizeTitle(raw)).toBe('x'.repeat(MAX_THEME_TITLE_LENGTH - 1));
    });

    it('al truncar un emoji no parte el par sustituto', () => {
      const raw = `${'x'.repeat(MAX_THEME_TITLE_LENGTH - 1)}🍕`;
      const result = normalizeTitle(raw);

      expect(result).toBe('x'.repeat(MAX_THEME_TITLE_LENGTH - 1));
      expect(result).not.toContain('\ud83c');
    });
  });
});
