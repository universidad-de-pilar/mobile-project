import { HttpException, UnprocessableEntityException } from '@nestjs/common';
import { DiscardCatalogThemeUseCase } from 'src/catalog-theme/application/discard-catalog-theme.use-case';
import { GetCatalogThemeUseCase } from 'src/catalog-theme/application/get-catalog-theme.use-case';
import { PublishCatalogThemeUseCase } from 'src/catalog-theme/application/publish-catalog-theme.use-case';
import { RemoveDraftImageUseCase } from 'src/catalog-theme/application/remove-draft-image.use-case';
import { ResetCatalogThemeUseCase } from 'src/catalog-theme/application/reset-catalog-theme.use-case';
import { SetDraftImageUseCase } from 'src/catalog-theme/application/set-draft-image.use-case';
import { UpdateDraftThemeUseCase } from 'src/catalog-theme/application/update-draft-theme.use-case';
import { DEFAULT_THEME, normalizeTheme, themeImagePaths } from 'src/catalog-theme/domain/theme';
import { mediaUnreadable } from 'src/products/domain/product.errors';

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(16),
]);

const theme = (extra: object = {}) =>
  normalizeTheme({ palette: 'ocean', ...extra });

const record = (draft: any = null, published: any = null) => ({
  tenant_id: 't1',
  draft,
  published,
  draft_image_paths: themeImagePaths(draft),
  published_image_paths: themeImagePaths(published),
  updated_at: new Date(),
});

describe('Catalog theme use cases', () => {
  const calls: string[] = [];
  const themeRepository = { find: jest.fn(), save: jest.fn() };
  const storage = { save: jest.fn(), remove: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    calls.length = 0;
    themeRepository.find.mockResolvedValue(null);
    themeRepository.save.mockImplementation(
      async (tenantId: string, draft: any, published: any) => {
        calls.push('save');
        return {
          tenant_id: tenantId,
          draft,
          published,
          updated_at: new Date(),
        };
      },
    );
    storage.save.mockImplementation(
      async (_tenantId: string, _buffer: Buffer, place: string) => {
        calls.push(`save-file:${place}`);
        return `t1/themes/new-${place}.webp`;
      },
    );
    storage.remove.mockImplementation(async (path: string) => {
      calls.push(`remove:${path}`);
    });
  });

  describe('GetCatalogThemeUseCase', () => {
    const useCase = () => new GetCatalogThemeUseCase(themeRepository);

    it('devuelve el borrador por defecto y nada publicado cuando no hay fila', async () => {
      expect(await useCase().execute('t1')).toEqual({
        draft: DEFAULT_THEME,
        published: null,
        dirty: false,
      });
    });

    it('marca dirty cuando el borrador difiere de lo publicado', async () => {
      themeRepository.find.mockResolvedValue(
        record(theme({ palette: 'berry' }), theme({ palette: 'ocean' })),
      );

      expect(await useCase().execute('t1')).toMatchObject({ dirty: true });
    });

    it('con draft NULL y published no NULL, el borrador es el default y dirty es true', async () => {
      themeRepository.find.mockResolvedValue(
        record(null, theme({ palette: 'berry' })),
      );

      expect(await useCase().execute('t1')).toEqual({
        draft: DEFAULT_THEME,
        published: theme({ palette: 'berry' }),
        dirty: true,
      });
    });
  });

  describe('UpdateDraftThemeUseCase', () => {
    const useCase = () =>
      new UpdateDraftThemeUseCase(themeRepository, storage);
    const data = {
      palette: 'violet' as const,
      font: 'sans' as const,
      categoryStyle: 'tabs' as const,
      cardVariant: 'large' as const,
      backgroundType: 'color' as const,
    };

    it('actualiza solo los estilos y conserva las imagenes del borrador sin tocar archivos', async () => {
      themeRepository.find.mockResolvedValue(
        record(theme({ images: { logo: 't1/themes/logo.webp' } }), theme()),
      );

      const result: any = await useCase().execute('t1', data);

      expect(themeRepository.save).toHaveBeenCalledWith(
        't1',
        normalizeTheme({
          ...data,
          images: { ...DEFAULT_THEME.images, logo: 't1/themes/logo.webp' },
        }),
        theme(),
      );
      expect(storage.remove).not.toHaveBeenCalled();
      expect(result.draft).toMatchObject({
        ...data,
        images: { logo: '/media/t1/themes/logo.webp' },
      });
      expect(result.dirty).toBe(true);
    });

    it('con draft NULL parte del default, no arrastra las imagenes publicadas y no borra archivos', async () => {
      themeRepository.find.mockResolvedValue(
        record(null, theme({ images: { banner: 't1/themes/banner.webp' } })),
      );

      const result: any = await useCase().execute('t1', data);

      expect(themeRepository.save).toHaveBeenCalledWith(
        't1',
        normalizeTheme({ ...data }),
        theme({ images: { banner: 't1/themes/banner.webp' } }),
      );
      expect(storage.remove).not.toHaveBeenCalled();
      expect(result.draft.images).toEqual(DEFAULT_THEME.images);
      expect(result.published.images.banner).toBe(
        '/media/t1/themes/banner.webp',
      );
    });

    it('conserva los campos nuevos del borrador cuando el body no los manda', async () => {
      themeRepository.find.mockResolvedValue(
        record(
          theme({
            buttonShape: 'pill',
            cornerStyle: 'marked',
            headerAlign: 'center',
            logoSize: 'large',
            headerStyle: 'separate',
            showPreviousPrice: true,
            title: 'Pedí en el mostrador',
          }),
          null,
        ),
      );

      const result: any = await useCase().execute('t1', data);

      expect(themeRepository.save).toHaveBeenCalledWith(
        't1',
        normalizeTheme({
          ...data,
          buttonShape: 'pill',
          cornerStyle: 'marked',
          headerAlign: 'center',
          logoSize: 'large',
          headerStyle: 'separate',
          showPreviousPrice: true,
          title: 'Pedí en el mostrador',
        }),
        null,
      );
      expect(result.draft).toMatchObject({
        buttonShape: 'pill',
        cornerStyle: 'marked',
        headerAlign: 'center',
        logoSize: 'large',
        headerStyle: 'separate',
        showPreviousPrice: true,
        title: 'Pedí en el mostrador',
      });
    });

    it('guarda y normaliza los campos nuevos cuando viajan en el body', async () => {
      themeRepository.find.mockResolvedValue(record(theme(), null));

      const result: any = await useCase().execute('t1', {
        ...data,
        buttonShape: 'square',
        cornerStyle: 'square',
        headerAlign: 'center',
        logoSize: 'large',
        headerStyle: 'separate',
        showPreviousPrice: true,
        title: '  Pedí\t\tdos   pizzas ',
      });

      expect(result.draft).toMatchObject({
        buttonShape: 'square',
        cornerStyle: 'square',
        headerAlign: 'center',
        logoSize: 'large',
        headerStyle: 'separate',
        showPreviousPrice: true,
        title: 'Pedí dos pizzas',
      });
    });
  });

  describe('SetDraftImageUseCase', () => {
    const useCase = () => new SetDraftImageUseCase(themeRepository, storage);

    it('rechaza un archivo que no es JPG, PNG ni WebP antes de escribir nada', async () => {
      const error: any = await useCase()
        .execute('t1', 'logo', Buffer.from('GIF89a......'))
        .catch((e) => e);

      expect(error).toBeInstanceOf(HttpException);
      expect(error.getResponse()).toMatchObject({
        code: 'UNSUPPORTED_MEDIA_TYPE',
      });
      expect(storage.save).not.toHaveBeenCalled();
      expect(themeRepository.save).not.toHaveBeenCalled();
    });

    it('propaga MEDIA_UNREADABLE del storage sin actualizar la fila', async () => {
      storage.save.mockRejectedValue(mediaUnreadable());

      const error: any = await useCase()
        .execute('t1', 'logo', png)
        .catch((e) => e);

      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(error.getResponse()).toMatchObject({ code: 'MEDIA_UNREADABLE' });
      expect(themeRepository.save).not.toHaveBeenCalled();
    });

    it('escribe el archivo, actualiza la fila y recien despues borra el sobrante', async () => {
      themeRepository.find.mockResolvedValue(
        record(theme({ images: { logo: 't1/themes/old.webp' } }), null),
      );

      const result: any = await useCase().execute('t1', 'logo', png);

      expect(storage.save).toHaveBeenCalledWith('t1', png, 'logo');
      expect(calls).toEqual([
        'save-file:logo',
        'save',
        'remove:t1/themes/old.webp',
      ]);
      expect(result.draft.images.logo).toBe('/media/t1/themes/new-logo.webp');
    });

    it('no borra la imagen vieja del borrador si el publicado todavia la usa', async () => {
      themeRepository.find.mockResolvedValue(
        record(
          theme({ images: { logo: 't1/themes/draft-old.webp' } }),
          theme({ images: { logo: 't1/themes/draft-old.webp' } }),
        ),
      );

      await useCase().execute('t1', 'logo', png);

      expect(calls).toEqual(['save-file:logo', 'save']);
      expect(storage.remove).not.toHaveBeenCalled();
    });

    it('borra el archivo nuevo si falla la escritura en la base', async () => {
      themeRepository.save.mockRejectedValue(new Error('db down'));

      await expect(useCase().execute('t1', 'banner', png)).rejects.toThrow(
        'db down',
      );
      expect(storage.remove).toHaveBeenCalledWith('t1/themes/new-banner.webp');
      expect(storage.remove).not.toHaveBeenCalledWith('t1/themes/old.webp');
    });

    it('con draft NULL el nuevo borrador parte del default y conserva las imagenes publicadas', async () => {
      themeRepository.find.mockResolvedValue(
        record(null, theme({ images: { logo: 't1/themes/published-logo.webp' } })),
      );

      const result: any = await useCase().execute('t1', 'logo', png);

      expect(themeRepository.save).toHaveBeenCalledWith(
        't1',
        normalizeTheme({ images: { logo: 't1/themes/new-logo.webp' } }),
        theme({ images: { logo: 't1/themes/published-logo.webp' } }),
      );
      expect(storage.remove).not.toHaveBeenCalled();
      expect(result.draft.images.logo).toBe('/media/t1/themes/new-logo.webp');
      expect(result.published.images.logo).toBe(
        '/media/t1/themes/published-logo.webp',
      );
    });

    it('borra el archivo de una portada vieja, que ya no es un lugar del contrato', async () => {
      const current = record(
        theme({ images: { logo: 't1/themes/logo.webp' } }),
        null,
      );
      themeRepository.find.mockResolvedValue({
        ...current,
        // El JSON guardado todavia tiene una portada: no viaja en el tema normalizado.
        draft_image_paths: [
          't1/themes/logo.webp',
          't1/themes/old-cover.webp',
        ],
      });

      await useCase().execute('t1', 'logo', png);

      expect(storage.remove).toHaveBeenCalledWith('t1/themes/old-cover.webp');
      expect(storage.remove).not.toHaveBeenCalledWith(
        't1/themes/new-logo.webp',
      );
    });
  });

  describe('RemoveDraftImageUseCase', () => {
    const useCase = () => new RemoveDraftImageUseCase(themeRepository, storage);

    it('quita la imagen del borrador y borra el archivo si nadie mas lo usa', async () => {
      themeRepository.find.mockResolvedValue(
        record(theme({ images: { banner: 't1/themes/banner.webp' } }), null),
      );

      const result: any = await useCase().execute('t1', 'banner');

      expect(themeRepository.save).toHaveBeenCalledWith(
        't1',
        normalizeTheme(theme()),
        null,
      );
      expect(storage.remove).toHaveBeenCalledWith('t1/themes/banner.webp');
      expect(result.draft.images.banner).toBeNull();
    });

    it('no borra el archivo si el publicado lo sigue usando', async () => {
      themeRepository.find.mockResolvedValue(
        record(
          theme({ images: { banner: 't1/themes/banner.webp' } }),
          theme({ images: { banner: 't1/themes/banner.webp' } }),
        ),
      );

      await useCase().execute('t1', 'banner');

      expect(storage.remove).not.toHaveBeenCalled();
    });

    it('sin fila devuelve el default sin escribir', async () => {
      expect(await useCase().execute('t1', 'logo')).toEqual({
        draft: DEFAULT_THEME,
        published: null,
        dirty: false,
      });
      expect(themeRepository.save).not.toHaveBeenCalled();
    });

    it('con draft NULL no borra la imagen del publicado: el borrador es el default', async () => {
      themeRepository.find.mockResolvedValue(
        record(null, theme({ images: { banner: 't1/themes/banner.webp' } })),
      );

      const result: any = await useCase().execute('t1', 'banner');

      expect(themeRepository.save).toHaveBeenCalledWith(
        't1',
        DEFAULT_THEME,
        theme({ images: { banner: 't1/themes/banner.webp' } }),
      );
      expect(storage.remove).not.toHaveBeenCalled();
      expect(result.published.images.banner).toBe(
        '/media/t1/themes/banner.webp',
      );
    });
  });

  describe('PublishCatalogThemeUseCase', () => {
    const useCase = () =>
      new PublishCatalogThemeUseCase(themeRepository, storage);

    it('copia el borrador al publicado, deja dirty en false y borra lo que ya no se usa', async () => {
      themeRepository.find.mockResolvedValue(
        record(
          theme({ images: { logo: 't1/themes/draft.webp' } }),
          theme({ images: { logo: 't1/themes/published.webp' } }),
        ),
      );

      const result: any = await useCase().execute('t1');

      expect(themeRepository.save).toHaveBeenCalledWith(
        't1',
        theme({ images: { logo: 't1/themes/draft.webp' } }),
        theme({ images: { logo: 't1/themes/draft.webp' } }),
      );
      expect(result.dirty).toBe(false);
      expect(storage.remove).toHaveBeenCalledWith('t1/themes/published.webp');
    });

    it('sin borrador publica el default', async () => {
      const result: any = await useCase().execute('t1');

      expect(themeRepository.save).toHaveBeenCalledWith('t1', null, null);
      expect(result).toEqual({
        draft: DEFAULT_THEME,
        published: null,
        dirty: false,
      });
    });

    it('con draft NULL publica el default aunque haya un publicado anterior y borra sus archivos', async () => {
      themeRepository.find.mockResolvedValue(
        record(
          null,
          theme({
            palette: 'berry',
            images: { banner: 't1/themes/published-banner.webp' },
          }),
        ),
      );

      const result: any = await useCase().execute('t1');

      expect(themeRepository.save).toHaveBeenCalledWith('t1', null, null);
      expect(storage.remove).toHaveBeenCalledWith(
        't1/themes/published-banner.webp',
      );
      expect(result).toEqual({
        draft: DEFAULT_THEME,
        published: null,
        dirty: false,
      });
    });
  });

  describe('DiscardCatalogThemeUseCase', () => {
    const useCase = () =>
      new DiscardCatalogThemeUseCase(themeRepository, storage);

    it('vuelve el borrador al publicado y borra las imagenes que solo estaban en el borrador', async () => {
      themeRepository.find.mockResolvedValue(
        record(
          theme({
            palette: 'berry',
            images: { banner: 't1/themes/draft-banner.webp' },
          }),
          theme({ palette: 'ocean' }),
        ),
      );

      const result: any = await useCase().execute('t1');

      expect(result.draft.palette).toBe('ocean');
      expect(result.dirty).toBe(false);
      expect(storage.remove).toHaveBeenCalledWith(
        't1/themes/draft-banner.webp',
      );
    });

    it('sin publicado vuelve al default', async () => {
      themeRepository.find.mockResolvedValue(
        record(theme({ palette: 'sand' }), null),
      );

      const result: any = await useCase().execute('t1');

      expect(themeRepository.save).toHaveBeenCalledWith('t1', null, null);
      expect(result).toEqual({
        draft: DEFAULT_THEME,
        published: null,
        dirty: false,
      });
    });
  });

  describe('ResetCatalogThemeUseCase', () => {
    const useCase = () =>
      new ResetCatalogThemeUseCase(themeRepository, storage);

    it('pone las dos versiones en NULL y borra todas las imagenes del tema', async () => {
      themeRepository.find.mockResolvedValue(
        record(
          theme({
            images: {
              logo: 't1/themes/logo.webp',
              banner: 't1/themes/banner.webp',
            },
          }),
          theme({
            images: {
              background: 't1/themes/bg.webp',
            },
          }),
        ),
      );

      const result: any = await useCase().execute('t1');

      expect(themeRepository.save).toHaveBeenCalledWith('t1', null, null);
      expect(storage.remove.mock.calls).toEqual([
        ['t1/themes/logo.webp'],
        ['t1/themes/banner.webp'],
        ['t1/themes/bg.webp'],
      ]);
      expect(result).toEqual({
        draft: DEFAULT_THEME,
        published: null,
        dirty: false,
      });
    });
  });
});
