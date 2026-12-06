import { getPublicCatalog } from './api';

const respond = (status: number, body: unknown) =>
  jest.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

const product = (extra: object = {}) => ({
  product_id: 'p1', name: 'Agua', description: null, price: '1500.00', image_url: null, tags: [], ...extra,
});

const catalog = (extra: object = {}) => ({
  tenant: { name: 'UNPILAR', slug: 'unpilar' },
  store: { store_id: 's1', name: 'Palermo', slug: 'palermo' },
  categories: [{ category_id: 'c1', name: 'Bebidas', products: [product()] }],
  tags: {},
  theme: null,
  ...extra,
});

describe('getPublicCatalog tags normalization', () => {
  it('falls back to an empty map and empty product tags when the response has no tags', async () => {
    const body: any = catalog();
    delete body.tags;
    delete body.categories[0].products[0].tags;
    globalThis.fetch = respond(200, body) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.tags).toEqual({});
    expect(result.categories[0].products[0].tags).toEqual([]);
  });

  it('ignores invalid tags values and keeps only string product codes', async () => {
    globalThis.fetch = respond(200, catalog({
      tags: 'sin_tacc',
      categories: [{ category_id: 'c1', name: 'Bebidas', products: [product({ tags: ['vegano', 7, null] })] }],
    })) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.tags).toEqual({});
    expect(result.categories[0].products[0].tags).toEqual(['vegano']);
  });

  it('drops tag entries without a label and maps an unknown color to accent', async () => {
    globalThis.fetch = respond(200, catalog({
      tags: {
        vegano: { label: 'Vegano', icon: 'leaf', color: 'purple' },
        roto: { icon: 'leaf', color: 'success' },
        texto: 'no-es-objeto',
      },
    })) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.tags).toEqual({ vegano: { label: 'Vegano', icon: 'leaf', color: 'accent' } });
  });
});
