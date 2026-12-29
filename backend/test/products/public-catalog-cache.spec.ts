import { INestApplication, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PublicCatalogController } from '../../src/products/api/public-catalog.controller';
import { GetPublicCatalogUseCase } from '../../src/products/application/get-public-catalog.use-case';

const theme = {
  palette: 'classic', font: 'classic', categoryStyle: 'chips', cardVariant: 'row', backgroundType: 'color',
  buttonShape: 'rounded', cornerStyle: 'soft', headerAlign: 'left', logoSize: 'small', title: '¿Qué vas a pedir?',
  images: { logo: null, banner: null, background: null },
};
const catalog = { categories: [{ category_id: 'c1', name: 'Pizzas', products: [] }], tags: {}, theme };

describe('public catalog caching', () => {
  let app: INestApplication;
  let execute: jest.Mock;

  beforeEach(async () => {
    execute = jest.fn().mockResolvedValue(catalog);
    const mod = await Test.createTestingModule({
      controllers: [PublicCatalogController],
      providers: [{ provide: GetPublicCatalogUseCase, useValue: { execute } }],
    }).compile();
    app = mod.createNestApplication();
    app.use((req: any, _res: any, next: () => void) => { req.tenant = { tenant_id: 't1' }; next(); });
    await app.init();
  });

  afterEach(() => app.close());

  it('returns an ETag and a short public Cache-Control', async () => {
    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').expect(200);
    expect(res.headers.etag).toBeDefined();
    expect(res.headers['cache-control']).toBe('public, max-age=5');
    expect(res.body).toEqual(catalog);
  });

  it('varies by X-Tenant-Slug so shared caches never mix tenants', async () => {
    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').expect(200);
    expect(res.headers.vary).toMatch(/X-Tenant-Slug/i);
  });

  it('answers 304 with no body when If-None-Match matches', async () => {
    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');
    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').set('If-None-Match', first.headers.etag).expect(304);
    expect(res.text).toBe('');
  });

  it('keeps the same ETag for the same body across requests (payload has no time fields)', async () => {
    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');
    const second = await request(app.getHttpServer()).get('/public/stores/s/catalog');

    expect(JSON.stringify(second.body)).not.toContain('server_now');
    expect(second.headers.etag).toBe(first.headers.etag);
  });

  it('keeps body and ETag when the menu only carries effective category values (018 backfill)', async () => {
    // Tras el backfill, menu_categories copia sort_order y deja display_name NULL: el catalogo
    // publico sigue exponiendo solo el nombre y el orden efectivos, sin metadatos nuevos.
    execute.mockResolvedValue({
      ...catalog,
      categories: [
        { category_id: 'c1', name: 'Bebidas', slots: [], products: [] },
        { category_id: 'c2', name: 'Postres', slots: [], products: [] },
      ],
    });

    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');
    const second = await request(app.getHttpServer()).get('/public/stores/s/catalog');

    expect(Object.keys(second.body.categories[0]).sort()).toEqual(['category_id', 'name', 'products', 'slots']);
    expect(second.body.categories.map((category: any) => category.name)).toEqual(['Bebidas', 'Postres']);
    expect(JSON.stringify(second.body)).toBe(JSON.stringify(first.body));
    expect(second.headers.etag).toBe(first.headers.etag);
  });

  it('changes the ETag when the catalog changes', async () => {
    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');
    execute.mockResolvedValue({ categories: [] });
    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').set('If-None-Match', first.headers.etag).expect(200);
    expect(res.headers.etag).not.toBe(first.headers.etag);
  });

  it('keeps the ETag stable with conditional prices and never filters expired ones', async () => {
    const product = {
      product_id: 'p1', name: 'Agua', description: null, price: '1500.00', image_url: null, tags: [], slots: [],
      prices: [
        { amount: '900.00', from: null, to: '2020-01-31', slots: [] },
        { amount: '1200.00', from: '2026-12-01', to: '2026-12-31', slots: [{ days: 64, start: '18:00', end: '20:00' }] },
      ],
    };
    execute.mockResolvedValue({ ...catalog, categories: [{ category_id: 'c1', name: 'Pizzas', products: [product] }] });

    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');
    const second = await request(app.getHttpServer()).get('/public/stores/s/catalog');

    expect(second.body.categories[0].products[0].prices).toEqual(product.prices);
    expect(JSON.stringify(second.body)).not.toContain('server_now');
    expect(JSON.stringify(second.body)).not.toContain('available_now');
    expect(second.headers.etag).toBe(first.headers.etag);
  });

  it('changes the ETag when only a conditional price changes', async () => {
    const product = { product_id: 'p1', name: 'Agua', price: '1500.00', prices: [{ amount: '900.00', from: null, to: null, slots: [] }] };
    const body = { ...catalog, categories: [{ category_id: 'c1', name: 'Pizzas', products: [product] }] };
    execute.mockResolvedValue(body);
    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');

    execute.mockResolvedValue({ ...body, categories: [{ ...body.categories[0], products: [{ ...product, prices: [{ amount: '950.00', from: null, to: null, slots: [] }] }] }] });
    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').set('If-None-Match', first.headers.etag).expect(200);

    expect(res.headers.etag).not.toBe(first.headers.etag);
    expect(res.body.categories[0].products[0].prices[0].amount).toBe('950.00');
  });

  it('keeps the ETag stable with option groups and changes it when only a group option changes', async () => {
    const optionGroup = {
      group_id: 'g1', name: 'Tamaño', kind: 'variant', selection_type: 'single', min_select: 1, max_select: 1,
      options: [{ option_id: 'o1', name: 'Grande', price_delta: '500.00', is_default: true, max_quantity: 1, sort_order: 0 }],
    };
    const product = { product_id: 'p1', name: 'Pizza', price: '1500.00', option_groups: [optionGroup] };
    const body = { ...catalog, categories: [{ category_id: 'c1', name: 'Pizzas', products: [product] }] };
    execute.mockResolvedValue(body);
    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');
    const second = await request(app.getHttpServer()).get('/public/stores/s/catalog');

    expect(JSON.stringify(second.body)).not.toContain('is_active');
    expect(second.headers.etag).toBe(first.headers.etag);

    const changed = { ...optionGroup, options: [{ ...optionGroup.options[0], price_delta: '600.00' }] };
    execute.mockResolvedValue({ ...body, categories: [{ ...body.categories[0], products: [{ ...product, option_groups: [changed] }] }] });
    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').set('If-None-Match', first.headers.etag).expect(200);

    expect(res.headers.etag).not.toBe(first.headers.etag);
    expect(res.body.categories[0].products[0].option_groups[0].options[0].price_delta).toBe('600.00');
  });

  it('changes the ETag when the published theme changes', async () => {
    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');
    execute.mockResolvedValue({ ...catalog, theme: { ...theme, palette: 'ocean' } });
    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').set('If-None-Match', first.headers.etag).expect(200);
    expect(res.headers.etag).not.toBe(first.headers.etag);
    expect(res.body.theme.palette).toBe('ocean');
  });

  it('changes the ETag when only the new theme fields change', async () => {
    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');
    execute.mockResolvedValue({
      ...catalog,
      theme: { ...theme, buttonShape: 'pill', cornerStyle: 'marked', headerAlign: 'center', logoSize: 'large', title: 'Pedí acá' },
    });
    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').set('If-None-Match', first.headers.etag).expect(200);
    expect(res.headers.etag).not.toBe(first.headers.etag);
    expect(res.body.theme).toMatchObject({ buttonShape: 'pill', cornerStyle: 'marked', headerAlign: 'center', logoSize: 'large', title: 'Pedí acá' });
    expect(res.headers['cache-control']).toBe('public, max-age=5');
  });

  it('changes the ETag when the tag metadata of the catalog changes', async () => {
    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');
    const tags = { sin_tacc: { label: 'Sin TACC', icon: null, color: 'accent' } };
    execute.mockResolvedValue({ ...catalog, tags });
    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').set('If-None-Match', first.headers.etag).expect(200);
    expect(res.headers.etag).not.toBe(first.headers.etag);
    expect(res.body.tags).toEqual(tags);
    expect(res.headers['cache-control']).toBe('public, max-age=5');
  });

  it('changes the ETag when delivery modes, shipping amount or opening hours change', async () => {
    const store = {
      store_id: 's1', name: 'Palermo', slug: 'palermo', timezone: 'America/Argentina/Buenos_Aires',
      delivery_modes: ['en_el_local'], shipping_amount: null, opening_hours: [],
    };
    execute.mockResolvedValue({ ...catalog, store });
    const first = await request(app.getHttpServer()).get('/public/stores/s/catalog');

    const variants = [
      { ...store, delivery_modes: ['en_el_local', 'retiro'] },
      { ...store, shipping_amount: '500.00' },
      { ...store, opening_hours: [{ days: 31, start: '08:00', end: '20:00' }] },
    ];
    for (const variant of variants) {
      execute.mockResolvedValue({ ...catalog, store: variant });
      const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').set('If-None-Match', first.headers.etag).expect(200);
      expect(res.headers.etag).not.toBe(first.headers.etag);
    }
  });

  it('keeps theme null without a published theme and caches the body as usual', async () => {
    execute.mockResolvedValue({ categories: [], tags: {}, theme: null });

    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').expect(200);

    expect(res.body.theme).toBeNull();
    expect(res.headers['cache-control']).toBe('public, max-age=5');
    expect(res.headers.etag).toBeDefined();
  });

  it('does not set cache headers on error responses', async () => {
    execute.mockRejectedValue(new NotFoundException());
    const res = await request(app.getHttpServer()).get('/public/stores/s/catalog').expect(404);
    expect(res.headers['cache-control']).toBeUndefined();
  });
});
