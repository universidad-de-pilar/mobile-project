import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { TOKEN_SERVICE } from 'src/auth/application/ports/token-service';
import { JwtAuthGuard } from 'src/auth/api/jwt-auth.guard';
import { CatalogThemeController } from 'src/catalog-theme/api/catalog-theme.controller';
import { DiscardCatalogThemeUseCase } from 'src/catalog-theme/application/discard-catalog-theme.use-case';
import { GetCatalogThemeUseCase } from 'src/catalog-theme/application/get-catalog-theme.use-case';
import { THEME_IMAGE_STORAGE } from 'src/catalog-theme/application/ports/theme-image-storage';
import { PublishCatalogThemeUseCase } from 'src/catalog-theme/application/publish-catalog-theme.use-case';
import { RemoveDraftImageUseCase } from 'src/catalog-theme/application/remove-draft-image.use-case';
import { ResetCatalogThemeUseCase } from 'src/catalog-theme/application/reset-catalog-theme.use-case';
import { SetDraftImageUseCase } from 'src/catalog-theme/application/set-draft-image.use-case';
import { UpdateDraftThemeUseCase } from 'src/catalog-theme/application/update-draft-theme.use-case';
import { CATALOG_THEME_REPOSITORY } from 'src/catalog-theme/domain/catalog-theme.repository';
import {
  DEFAULT_THEME,
  normalizeTheme,
} from 'src/catalog-theme/domain/theme';
import { PermissionsGuard } from 'src/roles/api/permissions.guard';
import { ROLE_REPOSITORY } from 'src/roles/domain/role.repository';
import { IMAGE_MAX_BYTES } from 'src/products/domain/product-image';
import { mediaUnreadable } from 'src/products/domain/product.errors';

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(16),
]);

const body = {
  palette: 'ocean',
  font: 'sans',
  categoryStyle: 'chips',
  cardVariant: 'compact',
  backgroundType: 'color',
};

describe('CatalogThemeController', () => {
  let app: INestApplication;
  const themeRepository = { find: jest.fn(), save: jest.fn() };
  const storage = { save: jest.fn(), remove: jest.fn() };
  const tokenService = { verify: jest.fn() };
  const roleRepository = {
    isRoot: jest.fn(),
    getPermissionCodesByUserId: jest.fn(),
  };

  const server = () => request(app.getHttpServer());

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [CatalogThemeController],
      providers: [
        { provide: CATALOG_THEME_REPOSITORY, useValue: themeRepository },
        { provide: THEME_IMAGE_STORAGE, useValue: storage },
        { provide: TOKEN_SERVICE, useValue: tokenService },
        { provide: ROLE_REPOSITORY, useValue: roleRepository },
        GetCatalogThemeUseCase,
        UpdateDraftThemeUseCase,
        SetDraftImageUseCase,
        RemoveDraftImageUseCase,
        PublishCatalogThemeUseCase,
        DiscardCatalogThemeUseCase,
        ResetCatalogThemeUseCase,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
      ],
    }).compile();

    app = mod.createNestApplication();
    // Reemplaza TenantMiddleware: resuelve t1 por defecto y t2 con X-Tenant-Slug.
    app.use((req: any, _res: any, next: () => void) => {
      const slug = req.headers['x-tenant-slug'];
      req.tenant = { tenant_id: slug === 't2' ? 't2' : 't1' };
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    jest.clearAllMocks();
    themeRepository.find.mockResolvedValue(null);
    themeRepository.save.mockImplementation(
      async (tenantId: string, draft: any, published: any) => ({
        tenant_id: tenantId,
        draft,
        published,
        updated_at: new Date(),
      }),
    );
    storage.save.mockResolvedValue('t1/themes/new-logo.webp');
    storage.remove.mockResolvedValue(undefined);
    tokenService.verify.mockResolvedValue({ sub: 'u1' });
    roleRepository.isRoot.mockResolvedValue(false);
    roleRepository.getPermissionCodesByUserId.mockResolvedValue([
      'catalog_theme:update',
    ]);
  });

  const authorized = (r: request.Test) => r.set('Authorization', 'Bearer good');

  it('responde 401 sin token en todos los endpoints privados', async () => {
    await server().get('/catalog-theme').expect(401);
    await server().put('/catalog-theme/draft').send(body).expect(401);
    await server()
      .put('/catalog-theme/draft/images/logo')
      .attach('file', png, 'a.png')
      .expect(401);
    await server().delete('/catalog-theme/draft/images/logo').expect(401);
    await server().post('/catalog-theme/publish').expect(401);
    await server().post('/catalog-theme/discard').expect(401);
    await server().post('/catalog-theme/reset').expect(401);
  });

  it('responde 403 cuando falta catalog_theme:update', async () => {
    roleRepository.getPermissionCodesByUserId.mockResolvedValue([
      'products:read',
    ]);

    await authorized(server().get('/catalog-theme')).expect(403);
    await authorized(server().post('/catalog-theme/publish')).expect(403);
  });

  it('no alcanza el tema de otro tenant: sin permiso en t2 responde 403 y no consulta la fila', async () => {
    roleRepository.getPermissionCodesByUserId.mockImplementation(
      async (_userId: string, tenantId: string) =>
        tenantId === 't1' ? ['catalog_theme:update'] : [],
    );

    await authorized(server().get('/catalog-theme').set('X-Tenant-Slug', 't2'))
      .expect(403);
    expect(themeRepository.find).not.toHaveBeenCalled();
  });

  it('consulta y escribe siempre el tema del tenant resuelto en la request', async () => {
    await authorized(server().get('/catalog-theme').set('X-Tenant-Slug', 't2'))
      .expect(200);

    expect(roleRepository.getPermissionCodesByUserId).toHaveBeenCalledWith(
      'u1',
      't2',
    );
    expect(themeRepository.find).toHaveBeenCalledWith('t2');
  });

  it('responde 200 con el tema por defecto sin fila', async () => {
    const res = await authorized(server().get('/catalog-theme')).expect(200);

    expect(res.body).toEqual({
      draft: DEFAULT_THEME,
      published: null,
      dirty: false,
    });
  });

  it('valida el catalogo cerrado de variantes con 400', async () => {
    for (const change of [
      { palette: 'neon' },
      { font: 'mono' },
      { categoryStyle: 'list' },
      { categoryStyle: 'grid' },
      { cardVariant: 'huge' },
      { backgroundType: 'video' },
      { buttonShape: 'capsule' },
      { cornerStyle: 'sharp' },
      { headerAlign: 'right' },
      { logoSize: 'huge' },
      { headerStyle: 'floating' },
      { showPreviousPrice: 'yes' },
    ]) {
      const res = await authorized(server().put('/catalog-theme/draft'))
        .send({ ...body, ...change })
        .expect(400);
      expect(res.body.message).toBeInstanceOf(Array);
    }
    expect(themeRepository.save).not.toHaveBeenCalled();
  });

  it('responde 400 con un titulo de mas de 40 caracteres o que no es texto', async () => {
    for (const title of ['a'.repeat(41), 42, { text: 'Pedí' }]) {
      const res = await authorized(server().put('/catalog-theme/draft'))
        .send({ ...body, title })
        .expect(400);
      expect(res.body.message).toBeInstanceOf(Array);
    }
    expect(themeRepository.save).not.toHaveBeenCalled();
  });

  it('acepta un titulo de exactamente 40 caracteres', async () => {
    const title = 'a'.repeat(40);

    const res = await authorized(server().put('/catalog-theme/draft'))
      .send({ ...body, title })
      .expect(200);

    expect(res.body.draft.title).toBe(title);
  });

  it('descarta los campos extra del body: images no modifica las imagenes del borrador', async () => {
    const draft = normalizeTheme({
      palette: 'berry',
      images: { logo: 't1/themes/existing.webp' },
    });
    themeRepository.find.mockResolvedValue({
      tenant_id: 't1',
      draft,
      published: null,
      updated_at: new Date(),
    });

    const res = await authorized(server().put('/catalog-theme/draft'))
      .send({
        ...body,
        images: { logo: 't1/themes/inyectada.webp' },
        published: draft,
        extra: true,
      })
      .expect(200);

    expect(themeRepository.save).toHaveBeenCalledTimes(1);
    const savedDraft = themeRepository.save.mock.calls[0][1];
    expect(Object.keys(savedDraft).sort()).toEqual([
      'backgroundType',
      'buttonShape',
      'cardVariant',
      'categoryStyle',
      'cornerStyle',
      'font',
      'headerAlign',
      'headerStyle',
      'images',
      'logoSize',
      'palette',
      'showPreviousPrice',
      'title',
    ]);
    expect(savedDraft.images.logo).toBe('t1/themes/existing.webp');
    expect(res.body.draft.images.logo).toBe(
      '/media/t1/themes/existing.webp',
    );
  });

  it('conserva los campos nuevos del borrador cuando el body no los manda', async () => {
    const draft = normalizeTheme({
      palette: 'classic',
      buttonShape: 'pill',
      cornerStyle: 'marked',
      headerAlign: 'center',
      logoSize: 'large',
      headerStyle: 'separate',
      showPreviousPrice: true,
      title: 'Pedí en el mostrador',
    });
    themeRepository.find.mockResolvedValue({
      tenant_id: 't1',
      draft,
      published: null,
      updated_at: new Date(),
    });

    const res = await authorized(server().put('/catalog-theme/draft'))
      .send(body)
      .expect(200);

    expect(res.body.draft).toMatchObject({
      ...body,
      buttonShape: 'pill',
      cornerStyle: 'marked',
      headerAlign: 'center',
      logoSize: 'large',
      headerStyle: 'separate',
      showPreviousPrice: true,
      title: 'Pedí en el mostrador',
    });
  });

  it('guarda los campos nuevos y normaliza el titulo que llega', async () => {
    const res = await authorized(server().put('/catalog-theme/draft'))
      .send({
        ...body,
        buttonShape: 'square',
        cornerStyle: 'square',
        headerAlign: 'center',
        logoSize: 'large',
        headerStyle: 'separate',
        showPreviousPrice: true,
        title: '  Pedí\t\tdos   pizzas ',
      })
      .expect(200);

    expect(res.body.draft).toMatchObject({
      buttonShape: 'square',
      cornerStyle: 'square',
      headerAlign: 'center',
      logoSize: 'large',
      headerStyle: 'separate',
      showPreviousPrice: true,
      title: 'Pedí dos pizzas',
    });
  });

  it('sin borrador guardado, los campos nuevos que faltan quedan en el default', async () => {
    const res = await authorized(server().put('/catalog-theme/draft'))
      .send(body)
      .expect(200);

    expect(res.body.draft).toMatchObject({
      buttonShape: 'rounded',
      cornerStyle: 'soft',
      headerAlign: 'left',
      logoSize: 'small',
      headerStyle: 'integrated',
      showPreviousPrice: false,
      title: '¿Qué vas a pedir?',
    });
  });

  it('responde 400 si el lugar de la imagen no es valido o falta el archivo', async () => {
    for (const place of ['favicon', 'cover']) {
      const invalid: any = await authorized(
        server().put(`/catalog-theme/draft/images/${place}`),
      )
        .attach('file', png, 'a.png')
        .expect(400);
      expect(invalid.body).toMatchObject({
        code: 'INVALID_THEME_PLACE',
        message: 'place must be logo, banner or background',
      });

      await authorized(
        server().delete(`/catalog-theme/draft/images/${place}`),
      ).expect(400);
    }

    const missing = await authorized(
      server().put('/catalog-theme/draft/images/logo'),
    ).expect(400);
    expect(missing.body.message).toBe('file is required');
  });

  it('responde 413 con una imagen de mas de 5 MB', async () => {
    const res = await authorized(
      server().put('/catalog-theme/draft/images/banner'),
    )
      .attach('file', Buffer.alloc(IMAGE_MAX_BYTES + 1), 'big.jpg')
      .expect(413);

    expect(res.body.code).toBe('MEDIA_TOO_LARGE');
  });

  it('acepta exactamente 5 MB, el mismo limite que la imagen de producto', async () => {
    const atLimit = Buffer.concat([
      png,
      Buffer.alloc(IMAGE_MAX_BYTES - png.length),
    ]);

    await authorized(server().put('/catalog-theme/draft/images/banner'))
      .attach('file', atLimit, 'limit.png')
      .expect(200);
  });

  it('responde 415 y 422 igual que las imagenes de producto', async () => {
    const unsupported = await authorized(
      server().put('/catalog-theme/draft/images/logo'),
    )
      .attach('file', Buffer.from('GIF89a......'), 'a.gif')
      .expect(415);
    expect(unsupported.body.code).toBe('UNSUPPORTED_MEDIA_TYPE');

    storage.save.mockRejectedValue(mediaUnreadable());
    const unreadable = await authorized(
      server().put('/catalog-theme/draft/images/logo'),
    )
      .attach('file', png, 'a.png')
      .expect(422);
    expect(unreadable.body.code).toBe('MEDIA_UNREADABLE');
  });

  it('sube una imagen y devuelve el borrador con la URL publica', async () => {
    const res = await authorized(
      server().put('/catalog-theme/draft/images/logo'),
    )
      .attach('file', png, 'a.png')
      .expect(200);

    expect(storage.save).toHaveBeenCalledWith('t1', expect.any(Buffer), 'logo');
    expect(res.body.draft.images.logo).toBe('/media/t1/themes/new-logo.webp');
    expect(res.body.dirty).toBe(true);
  });

  it('publica, descarta y restablece con POST y responde 200', async () => {
    for (const path of [
      '/catalog-theme/publish',
      '/catalog-theme/discard',
      '/catalog-theme/reset',
    ]) {
      const res = await authorized(server().post(path)).expect(200);
      expect(res.body.draft).toEqual(DEFAULT_THEME);
    }
  });
});
