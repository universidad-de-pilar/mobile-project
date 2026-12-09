import { getPublicCatalog } from './api';

const respond = (status: number, body: unknown) =>
  jest.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

const group = {
  group_id: 'g1',
  name: 'Aderezos',
  kind: 'modifier',
  selection_type: 'single',
  min_select: 1,
  max_select: 1,
  options: [
    { option_id: 'o1', name: 'Cheddar', price_delta: '1.00', is_default: true, max_quantity: 1, sort_order: 0 },
  ],
};

const item = (extra: object = {}) => ({
  slot_item_id: 'i1',
  product_id: 'hamburguesa',
  name: 'Hamburguesa',
  image_url: '/media/burger.png',
  quantity: 1,
  price_delta: '0.00',
  is_default: true,
  sort_order: 0,
  slots: [{ days: 127, start: '08:00', end: '12:00' }],
  category_slots: [{ days: 127, start: '09:00', end: '23:00' }],
  option_groups: [group],
  ...extra,
});

const slot = (extra: object = {}) => ({
  slot_id: 's1',
  name: 'Hamburguesa',
  kind: 'fixed',
  min_select: 1,
  max_select: 1,
  sort_order: 0,
  items: [item()],
  ...extra,
});

const product = (extra: object = {}) => ({
  product_id: 'combo',
  name: 'Combo Mediodía',
  description: null,
  price: '4500.00',
  image_url: null,
  tags: [],
  slots: [],
  prices: [],
  option_groups: [],
  ...extra,
});

const catalog = (extra: object = {}) => ({
  tenant: { name: 'UNPILAR', slug: 'unpilar' },
  store: { store_id: 's1', name: 'Palermo', slug: 'palermo' },
  categories: [{ category_id: 'c1', name: 'Combos', products: [product()] }],
  tags: {},
  theme: null,
  ...extra,
});

const comboOf = async (value: unknown) => {
  globalThis.fetch = respond(200, catalog({
    categories: [{ category_id: 'c1', name: 'Combos', products: [product({ combo: value })] }],
  })) as typeof fetch;
  return (await getPublicCatalog('palermo', 'unpilar')).categories[0].products[0].combo;
};

describe('getPublicCatalog combo normalization', () => {
  it('un producto sin combo queda en null', async () => {
    globalThis.fetch = respond(200, catalog()) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.categories[0].products[0].combo).toBeNull();
  });

  it('un combo no objeto o sin slots válidos queda en null', async () => {
    expect(await comboOf('basura')).toBeNull();
    expect(await comboOf({ slots: [] })).toBeNull();
    expect(await comboOf({ slots: 'nope' })).toBeNull();
  });

  it('conserva la estructura con las franjas y los grupos de cada hijo (F6-N8)', async () => {
    const combo = await comboOf({ slots: [slot()] });

    expect(combo?.slots).toHaveLength(1);
    const [first] = combo?.slots[0].items ?? [];
    expect(first).toMatchObject({
      slot_item_id: 'i1',
      product_id: 'hamburguesa',
      name: 'Hamburguesa',
      quantity: 1,
      price_delta: '0.00',
      is_default: true,
      slots: [{ days: 127, start: '08:00', end: '12:00' }],
      category_slots: [{ days: 127, start: '09:00', end: '23:00' }],
      option_groups: [group],
    });
    // La imagen viaja como path y se resuelve igual que la del producto.
    expect(first.image_url).toContain('/media/burger.png');
  });

  it('descarta los slots y los items malformados sin tirar el combo', async () => {
    const combo = await comboOf({
      slots: [
        slot({ slot_id: 'sin-items', items: [] }),
        slot({ slot_id: 'malo', kind: 'otro' }),
        slot({ slot_id: 'minimo', min_select: 2, max_select: 1 }),
        slot({
          slot_id: 's2',
          items: [
            item({ slot_item_id: 'i-ok', product_id: 'papas', name: 'Papas' }),
            item({ slot_item_id: '', product_id: 'x', name: 'Sin id' }),
            item({ slot_item_id: 'i-sin-producto', product_id: '', name: 'Sin producto' }),
            item({ slot_item_id: 'i-sin-nombre', product_id: 'y', name: '' }),
            'basura',
          ],
        }),
      ],
    });

    expect(combo?.slots.map((row) => row.slot_id)).toEqual(['sin-items', 's2']);
    // Un slot obligatorio sin items se conserva para que la hoja lo informe.
    expect(combo?.slots[0].items).toEqual([]);
    expect(combo?.slots[1].items.map((row) => row.slot_item_id)).toEqual(['i-ok']);
  });

  it('normaliza los datos que faltan del hijo con valores seguros', async () => {
    const combo = await comboOf({
      slots: [slot({ items: [{ slot_item_id: 'i1', product_id: 'p1', name: 'Hijo' }] })],
    });
    const [first] = combo?.slots[0].items ?? [];

    expect(first).toMatchObject({
      image_url: null,
      quantity: 1,
      price_delta: '0.00',
      is_default: false,
      sort_order: 0,
      slots: [],
      category_slots: [],
      option_groups: [],
    });
  });
});
