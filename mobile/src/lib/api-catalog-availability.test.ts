import { DEFAULT_STORE_TIME_ZONE, getPublicCatalog } from './api';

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
  ...extra,
});

const catalog = (extra: object = {}) => ({
  tenant: { name: 'UNPILAR', slug: 'unpilar' },
  store: { store_id: 's1', name: 'Palermo', slug: 'palermo', timezone: 'America/Argentina/Buenos_Aires' },
  categories: [{ category_id: 'c1', name: 'Bebidas', slots: [], products: [product()] }],
  tags: {},
  theme: null,
  ...extra,
});

describe('getPublicCatalog availability normalization', () => {
  it('defaults missing slots to [] and a missing timezone to the factory zone', async () => {
    const body: any = catalog();
    delete body.store.timezone;
    delete body.categories[0].slots;
    delete body.categories[0].products[0].slots;
    globalThis.fetch = respond(200, body) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.store.timezone).toBe(DEFAULT_STORE_TIME_ZONE);
    expect(result.categories[0].slots).toEqual([]);
    expect(result.categories[0].products[0].slots).toEqual([]);
  });

  it('falls back to the factory zone when the timezone is not a valid IANA zone', async () => {
    globalThis.fetch = respond(200, catalog({
      store: { store_id: 's1', name: 'Palermo', slug: 'palermo', timezone: 'Invalid/Zone' },
    })) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.store.timezone).toBe(DEFAULT_STORE_TIME_ZONE);
  });

  it('keeps a valid IANA zone as it arrives', async () => {
    globalThis.fetch = respond(200, catalog({
      store: { store_id: 's1', name: 'Palermo', slug: 'palermo', timezone: 'America/New_York' },
    })) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.store.timezone).toBe('America/New_York');
  });

  it('drops malformed slots and sorts the valid ones deterministically', async () => {
    globalThis.fetch = respond(200, catalog({
      categories: [{
        category_id: 'c1',
        name: 'Bebidas',
        slots: [
          { days: 96, start: '20:00', end: '24:00' },
          { days: 0, start: '08:00', end: '12:00' },
          { days: 128, start: '08:00', end: '12:00' },
          { days: 1.5, start: '08:00', end: '12:00' },
          { days: 1, start: '8:00', end: '12:00' },
          { days: 1, start: '08:00', end: '12:60' },
          { days: 1, start: '12:00', end: '12:00' },
          { days: 1, start: '13:00', end: '12:00' },
          'no-es-objeto',
          null,
        ],
        products: [product({
          slots: [
            { days: 127, start: '08:00', end: '24:00' },
            { days: 31, start: '08:00', end: '12:00' },
            { days: 64, start: '23:00', end: '23:30' },
          ],
        })],
      }],
    })) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.categories[0].slots).toEqual([{ days: 96, start: '20:00', end: '24:00' }]);
    expect(result.categories[0].products[0].slots).toEqual([
      { days: 31, start: '08:00', end: '12:00' },
      { days: 64, start: '23:00', end: '23:30' },
      { days: 127, start: '08:00', end: '24:00' },
    ]);
  });

  it('leaves a non-array slots value as an empty list', async () => {
    globalThis.fetch = respond(200, catalog({
      categories: [{ category_id: 'c1', name: 'Bebidas', slots: '08:00-12:00', products: [product({ slots: 7 })] }],
    })) as typeof fetch;

    const result = await getPublicCatalog('palermo', 'unpilar');

    expect(result.categories[0].slots).toEqual([]);
    expect(result.categories[0].products[0].slots).toEqual([]);
  });
});

describe('getPublicCatalog prices normalization', () => {
  const pricesOf = (value: unknown) => {
    globalThis.fetch = respond(200, catalog({ categories: [{ category_id: 'c1', name: 'Bebidas', slots: [], products: [product({ prices: value })] }] })) as typeof fetch;
    return getPublicCatalog('palermo', 'unpilar').then((r) => r.categories[0].products[0].prices);
  };

  it('defaults missing or non-array prices to []', async () => {
    expect(await pricesOf(undefined)).toEqual([]);
    expect(await pricesOf('900.00')).toEqual([]);
  });

  it('drops malformed prices (bad amount, invalid calendar date, non-object)', async () => {
    const prices = await pricesOf([
      { amount: '12,50', from: null, to: null, slots: [] },
      { amount: 1200, from: null, to: null, slots: [] },
      { amount: '100.00', from: '2026-02-30', to: '2026-03-01', slots: [] },
      { amount: '100.00', from: '2026-12-01', to: '2026-12-31', slots: [] },
      'no-es-objeto',
      null,
    ]);

    expect(prices).toEqual([{ amount: '100.00', from: '2026-12-01', to: '2026-12-31', slots: [] }]);
  });

  it('normalizes open dates to null and missing slots to []', async () => {
    const prices = await pricesOf([{ amount: '900.00', from: undefined, to: null }]);

    expect(prices).toEqual([{ amount: '900.00', from: null, to: null, slots: [] }]);
  });

  it('normalizes slots and sorts prices with comparePrices', async () => {
    const prices = await pricesOf([
      { amount: '1200.00', from: '2026-12-01', to: '2026-12-31', slots: [] },
      {
        amount: '900.00',
        from: null,
        to: null,
        slots: [
          { days: 64, start: '18:00', end: '20:00' },
          { days: 1, start: '12:00', end: '08:00' },
        ],
      },
    ]);

    expect(prices).toEqual([
      { amount: '900.00', from: null, to: null, slots: [{ days: 64, start: '18:00', end: '20:00' }] },
      { amount: '1200.00', from: '2026-12-01', to: '2026-12-31', slots: [] },
    ]);
  });
});

describe('ApiError details', () => {
  it('dedupes the unavailable reasons from the 409 details', async () => {
    globalThis.fetch = respond(409, {
      code: 'PRODUCTS_UNAVAILABLE',
      message: 'Hay productos que ya no están disponibles',
      details: [
        { product_id: 'p1', name: 'Milanesa', reason: 'out_of_schedule' },
        { product_id: 'p2', name: 'Flan', reason: 'out_of_schedule' },
        { product_id: 'p3', name: 'Pizza', reason: 'unavailable' },
      ],
    }) as typeof fetch;

    await expect(getPublicCatalog('palermo', 'unpilar')).rejects.toMatchObject({
      unavailableNames: ['Milanesa', 'Flan', 'Pizza'],
      unavailableReasons: ['out_of_schedule', 'unavailable'],
    });
  });

  it('keeps the not_found reason even when the 409 does not name the removed product', async () => {
    globalThis.fetch = respond(409, {
      code: 'PRODUCTS_UNAVAILABLE',
      message: 'Hay productos que ya no están disponibles',
      details: [
        { product_id: 'p1', reason: 'not_found' },
        { product_id: 'p2', name: 'Agotado', reason: 'unavailable' },
      ],
    }) as typeof fetch;

    await expect(getPublicCatalog('palermo', 'unpilar')).rejects.toMatchObject({
      unavailableNames: ['Agotado'],
      unavailableReasons: ['not_found', 'unavailable'],
    });
  });
});

describe('getPublicCatalog delivery normalization', () => {
  it('un catálogo sin los campos nuevos queda solo con En el local, sin envío y siempre abierto', async () => {
    const body: any = catalog();
    delete body.store.delivery_modes;
    delete body.store.shipping_amount;
    delete body.store.opening_hours;
    globalThis.fetch = respond(200, body) as typeof fetch;

    const { store } = await getPublicCatalog('palermo', 'unpilar');

    expect(store.delivery_modes).toEqual(['en_el_local']);
    expect(store.shipping_amount).toBeNull();
    expect(store.opening_hours).toEqual([]);
  });

  it('normaliza modos, costo y franjas con valores inválidos', async () => {
    globalThis.fetch = respond(200, catalog({
      store: {
        store_id: 's1',
        name: 'Palermo',
        slug: 'palermo',
        timezone: 'America/Argentina/Buenos_Aires',
        delivery_modes: ['envio', 'raro', 'en_el_local', 'envio'],
        shipping_amount: '500.00',
        opening_hours: [
          { days: 96, start: '20:00', end: '24:00' },
          { days: 0, start: '08:00', end: '12:00' },
          { days: 31, start: '08:00', end: '20:00' },
        ],
      },
    })) as typeof fetch;

    const { store } = await getPublicCatalog('palermo', 'unpilar');

    expect(store.delivery_modes).toEqual(['en_el_local', 'envio']);
    expect(store.shipping_amount).toBe('500.00');
    expect(store.opening_hours).toEqual([
      { days: 31, start: '08:00', end: '20:00' },
      { days: 96, start: '20:00', end: '24:00' },
    ]);
  });

  it('pide revalidación condicional del catálogo cuando se indica', async () => {
    const fetchMock = respond(200, catalog());
    globalThis.fetch = fetchMock as typeof fetch;

    await getPublicCatalog('palermo', 'unpilar', { revalidate: true });
    expect((fetchMock.mock.calls[0][1] as RequestInit).cache).toBe('no-cache');

    await getPublicCatalog('palermo', 'unpilar');
    expect((fetchMock.mock.calls[1][1] as RequestInit).cache).toBeUndefined();
  });

  it('un costo con formato inválido o modos vacíos cae a los defaults', async () => {
    globalThis.fetch = respond(200, catalog({
      store: {
        store_id: 's1',
        name: 'Palermo',
        slug: 'palermo',
        timezone: 'America/Argentina/Buenos_Aires',
        delivery_modes: [],
        shipping_amount: 'abc',
        opening_hours: 'nada',
      },
    })) as typeof fetch;

    const { store } = await getPublicCatalog('palermo', 'unpilar');

    expect(store.delivery_modes).toEqual(['en_el_local']);
    expect(store.shipping_amount).toBeNull();
    expect(store.opening_hours).toEqual([]);
  });
});
