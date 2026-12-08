import { getPublicCatalog } from './api';

const respond = (status: number, body: unknown) =>
  jest.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

const product = (extra: object = {}) => ({
  product_id: 'p1',
  name: 'Agua',
  description: null,
  price: '1500.00',
  image_url: null,
  tags: [],
  slots: [],
  prices: [],
  ...extra,
});

const catalog = (extra: object = {}) => ({
  tenant: { name: 'UNPILAR', slug: 'unpilar' },
  store: { store_id: 's1', name: 'Palermo', slug: 'palermo' },
  categories: [{ category_id: 'c1', name: 'Bebidas', products: [product()] }],
  tags: {},
  theme: null,
  ...extra,
});

const group = (extra: object = {}) => ({
  group_id: 'g1',
  name: 'Tamaño',
  kind: 'variant',
  selection_type: 'single',
  min_select: 1,
  max_select: 1,
  options: [
    { option_id: 'o1', name: 'Chica', price_delta: '0.00', is_default: true, max_quantity: 1, sort_order: 0 },
    { option_id: 'o2', name: 'Grande', price_delta: '500.00', is_default: false, max_quantity: 2, sort_order: 1 },
  ],
  ...extra,
});

describe('getPublicCatalog option group normalization', () => {
  it('un producto sin option_groups queda con []', async () => {
    const body: any = catalog();
    delete body.categories[0].products[0].option_groups;
    globalThis.fetch = respond(200, body) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.categories[0].products[0].option_groups).toEqual([]);
  });

  it('conserva los grupos y opciones válidos en el orden del servidor', async () => {
    globalThis.fetch = respond(200, catalog({
      categories: [{ category_id: 'c1', name: 'Bebidas', products: [product({ option_groups: [group()] })] }],
    })) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.categories[0].products[0].option_groups).toEqual([group()]);
  });

  it('descarta un grupo con kind, selection_type o mín/máx inválidos', async () => {
    globalThis.fetch = respond(200, catalog({
      categories: [{
        category_id: 'c1',
        name: 'Bebidas',
        products: [product({
          option_groups: [
            group({ group_id: 'g2', kind: 'otro' }),
            group({ group_id: 'g3', selection_type: 'todas' }),
            group({ group_id: 'g4', min_select: -1 }),
            group({ group_id: 'g5', max_select: 0 }),
            group(),
          ],
        })],
      }],
    })) as typeof fetch;

    const groups = (await getPublicCatalog('palermo', 'unpilar')).categories[0].products[0].option_groups;

    expect(groups.map((row) => row.group_id)).toEqual(['g1']);
  });

  it('descarta las opciones malformadas sin tirar el grupo', async () => {
    globalThis.fetch = respond(200, catalog({
      categories: [{
        category_id: 'c1',
        name: 'Bebidas',
        products: [product({
          option_groups: [group({
            options: [
              { option_id: 'o3', name: 'Sin precio', price_delta: 'abc' },
              { option_id: '', name: 'Sin id', price_delta: '1.00' },
              { option_id: 'o4', name: '', price_delta: '1.00' },
              { option_id: 'o5', name: 'Sin extras' },
            ],
          })],
        })],
      }],
    })) as typeof fetch;

    const [first] = (await getPublicCatalog('palermo', 'unpilar')).categories[0].products[0].option_groups;

    expect(first.options).toEqual([]);
  });

  it('normaliza los campos opcionales de una opción', async () => {
    globalThis.fetch = respond(200, catalog({
      categories: [{
        category_id: 'c1',
        name: 'Bebidas',
        products: [product({
          option_groups: [group({
            options: [{ option_id: 'o9', name: 'Extra', price_delta: '1.50', max_quantity: 0 }],
          })],
        })],
      }],
    })) as typeof fetch;

    const [first] = (await getPublicCatalog('palermo', 'unpilar')).categories[0].products[0].option_groups;

    expect(first.options[0]).toEqual({
      option_id: 'o9',
      name: 'Extra',
      price_delta: '1.50',
      is_default: false,
      max_quantity: 1,
      sort_order: 0,
    });
  });
});
