import { configureAuth } from './api';
import { findStoreMenuId, listProducts, saveMenuItems, type Menu, type MenuDetail, type Product } from './admin-api';

const respond = (status: number, body: unknown) =>
  jest.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

// Quita el origen para comparar solo la ruta pedida.
const pathOf = (url: unknown) => String(url).replace(/^https?:\/\/[^/]+/, '');

const product = (over: Partial<Product> = {}): Product => ({
  product_id: 'p1',
  category_id: 'c1',
  name: 'Agua',
  description: null,
  price: '1500.00',
  image_url: null,
  sku: 'AGUA-500',
  tags: [],
  slots: [],
  prices: [],
  ...over,
});

const menu = (id: string, name: string): Menu => ({
  menu_id: id,
  name,
  store_count: 0,
  item_count: 0,
  created_at: '',
  updated_at: '',
});

const detail = (id: string, storeIds: string[]): MenuDetail => ({
  ...menu(id, id),
  items: [],
  stores: storeIds.map((storeId) => ({ store_id: storeId, name: `Local ${storeId}`, slug: storeId })),
  categories: [],
});

function menuIndexMock(menus: Menu[], details: Record<string, MenuDetail>) {
  return jest.fn(async (url: string) => {
    const path = pathOf(url);
    const id = path.startsWith('/menus/') ? path.slice('/menus/'.length) : null;
    const body = id === null ? menus : details[id];
    if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  configureAuth({ getToken: () => 'tok', onUnauthorized: jest.fn() });
});

describe('listProducts', () => {
  it('manda store_id y conserva el sold_out del local', async () => {
    const fetchMock = respond(200, [product({ sold_out: true })]);
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await listProducts('s1');

    expect(pathOf(fetchMock.mock.calls[0][0])).toBe('/products?store_id=s1');
    expect(result[0].sold_out).toBe(true);
  });

  it('sin store_id no manda query y el producto del tenant no trae sold_out', async () => {
    const fetchMock = respond(200, [product()]);
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await listProducts();

    expect(pathOf(fetchMock.mock.calls[0][0])).toBe('/products');
    expect(result[0]).not.toHaveProperty('sold_out');
  });

  it('arma la query solo con la categoría cuando no hay local', async () => {
    const fetchMock = respond(200, []);
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await listProducts(undefined, 'c1');

    expect(pathOf(fetchMock.mock.calls[0][0])).toBe('/products?category_id=c1');
  });
});

describe('saveMenuItems', () => {
  it('envía la forma agrupada con el orden de categorías y productos', async () => {
    const saved: MenuDetail = {
      ...detail('m1', []),
      categories: [{ category_id: 'c1', name: 'Bebidas', display_name: 'Tragos', sort_order: 0 }],
    };
    const fetchMock = respond(200, saved);
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await saveMenuItems('m1', [
      { category_id: 'c1', display_name: 'Tragos', product_ids: ['p1', 'p2'] },
      { category_id: 'c2', product_ids: ['p3'] },
    ]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(pathOf(url)).toBe('/menus/m1/items');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(String(init.body))).toEqual({
      categories: [
        { category_id: 'c1', display_name: 'Tragos', product_ids: ['p1', 'p2'] },
        { category_id: 'c2', product_ids: ['p3'] },
      ],
    });
    expect(result.categories[0].display_name).toBe('Tragos');
  });
});

describe('findStoreMenuId', () => {
  it('devuelve null sin menús', async () => {
    globalThis.fetch = menuIndexMock([], {});
    await expect(findStoreMenuId('s1')).resolves.toBeNull();
  });

  it('resuelve el local con un único menú', async () => {
    globalThis.fetch = menuIndexMock([menu('m1', 'Uno')], { m1: detail('m1', ['s1']) });
    await expect(findStoreMenuId('s1')).resolves.toBe('m1');
  });

  it('encuentra el menú correcto entre varios', async () => {
    globalThis.fetch = menuIndexMock(
      [menu('m1', 'Uno'), menu('m2', 'Dos')],
      { m1: detail('m1', ['s1']), m2: detail('m2', ['s2', 's3']) },
    );
    await expect(findStoreMenuId('s3')).resolves.toBe('m2');
  });

  it('devuelve null si ningún menú tiene el local', async () => {
    globalThis.fetch = menuIndexMock([menu('m1', 'Uno')], { m1: detail('m1', ['s1']) });
    await expect(findStoreMenuId('s9')).resolves.toBeNull();
  });
});
