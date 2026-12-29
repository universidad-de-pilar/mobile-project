import { configureAuth } from './api';
import {
  createOptionGroup,
  createOrder,
  createProduct,
  deleteOptionGroup,
  findStoreMenuId,
  getOptionGroup,
  getOrder,
  getStore,
  listBoardOrders,
  listOptionGroups,
  listOrders,
  listProducts,
  saveMenuItems,
  setTenantLicense,
  updateOptionGroup,
  updateProduct,
  updateStore,
  type Menu,
  type MenuDetail,
  type Product,
} from './admin-api';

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
  product_type: 'simple',
  tags: [],
  slots: [],
  prices: [],
  option_groups: [],
  combo: null,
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

describe('option_groups del producto', () => {
  it('normaliza a [] un producto sin option_groups', async () => {
    const { option_groups: _omitted, ...withoutGroups } = product();
    globalThis.fetch = respond(200, [withoutGroups]) as unknown as typeof fetch;

    const [result] = await listProducts();

    expect(result.option_groups).toEqual([]);
  });

  it('conserva los grupos y sus opciones tal como llegan', async () => {
    const group = {
      group_id: 'g1',
      name: 'Tamaño',
      kind: 'variant' as const,
      selection_type: 'single' as const,
      min_select: 1,
      max_select: 1,
      options: [
        { option_id: 'o1', name: 'Grande', price_delta: '500.00', is_default: true, max_quantity: 1, is_active: true, sort_order: 0 },
      ],
    };
    globalThis.fetch = respond(200, [product({ option_groups: [group] })]) as unknown as typeof fetch;

    const [result] = await listProducts();

    expect(result.option_groups).toEqual([group]);
  });
});

describe('combo del producto (F6)', () => {
  const slot = {
    slot_id: 's1',
    name: 'Papas',
    kind: 'choice' as const,
    min_select: 1,
    max_select: 1,
    sort_order: 0,
    items: [
      { slot_item_id: 'i1', product_id: 'p2', name: 'Medianas', quantity: 1, price_delta: '0.00', is_default: true, sort_order: 0 },
      { slot_item_id: 'i2', product_id: 'p3', name: 'Grandes', quantity: 1, price_delta: '3.00', is_default: false, sort_order: 1 },
    ],
  };

  it('normaliza a simple sin estructura un producto sin los campos nuevos', async () => {
    const { product_type: _t, combo: _c, ...withoutCombo } = product();
    globalThis.fetch = respond(200, [withoutCombo]) as unknown as typeof fetch;

    const [result] = await listProducts();

    expect(result.product_type).toBe('simple');
    expect(result.combo).toBeNull();
  });

  it('conserva la estructura y descarta los slots e items mal formados', async () => {
    globalThis.fetch = respond(200, [
      product({
        product_type: 'combo',
        combo: {
          slots: [
            slot,
            { slot_id: 's2', kind: 'otro', min_select: 0, max_select: 1, items: [] },
            { slot_id: 's3', name: 'Bebida', kind: 'choice', min_select: 0, max_select: 1, sort_order: 1, items: [{ slot_item_id: 'i9', name: 'Sin producto' }] },
          ],
        } as unknown as Product['combo'],
      }),
    ]) as unknown as typeof fetch;

    const [result] = await listProducts();

    expect(result.product_type).toBe('combo');
    expect(result.combo?.slots.map((candidate) => candidate.slot_id)).toEqual(['s1', 's3']);
    expect(result.combo?.slots[0].items).toEqual(slot.items);
    expect(result.combo?.slots[1].items).toEqual([]);
  });

  it('envía product_type y combo al crear y actualizar', async () => {
    const fetchMock = respond(200, product({ product_type: 'combo' }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const combo = { slots: [{ name: 'Papas', kind: 'choice' as const, min_select: 1, max_select: 1, items: [{ product_id: 'p2', quantity: 1, price_delta: '0.00', is_default: true }] }] };

    await createProduct({ category_id: 'c1', name: 'Combo', price: '45.00', sku: 'C-1', tags: [], slots: [], prices: [], product_type: 'combo', combo });
    await updateProduct('p1', { product_type: 'simple', combo: { slots: [] } });

    const [createUrl, createInit] = fetchMock.mock.calls[0];
    const [updateUrl, updateInit] = fetchMock.mock.calls[1];
    expect(pathOf(createUrl)).toBe('/products');
    expect(JSON.parse(String(createInit.body))).toMatchObject({ product_type: 'combo', combo });
    expect(pathOf(updateUrl)).toBe('/products/p1');
    expect(JSON.parse(String(updateInit.body))).toEqual({ product_type: 'simple', combo: { slots: [] } });
  });
});

describe('CRUD de grupos de opciones', () => {
  const body = {
    name: 'Tamaño',
    kind: 'variant' as const,
    selection_type: 'single' as const,
    min_select: 1,
    max_select: 1,
    options: [
      { option_id: 'o1', name: 'Chica', price_delta: '0.00', is_default: true, max_quantity: 1, is_active: false },
      { name: 'Grande', price_delta: '500.00', is_default: false, max_quantity: 1, is_active: true },
    ],
  };

  it('lista y lee un grupo', async () => {
    const fetchMock = respond(200, []);
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await listOptionGroups();
    expect(pathOf(fetchMock.mock.calls[0][0])).toBe('/option-groups');

    await getOptionGroup('g1');
    expect(pathOf(fetchMock.mock.calls[1][0])).toBe('/option-groups/g1');
  });

  it('crea y actualiza reenviando option_id e is_active (F5-N6)', async () => {
    const fetchMock = respond(200, {});
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await createOptionGroup(body);
    await updateOptionGroup('g1', body);

    const [createUrl, createInit] = fetchMock.mock.calls[0];
    const [updateUrl, updateInit] = fetchMock.mock.calls[1];
    expect(pathOf(createUrl)).toBe('/option-groups');
    expect(createInit.method).toBe('POST');
    expect(pathOf(updateUrl)).toBe('/option-groups/g1');
    expect(updateInit.method).toBe('PATCH');
    expect(JSON.parse(String(updateInit.body)).options).toEqual(body.options);
  });

  it('borra con DELETE', async () => {
    const fetchMock = respond(204, {});
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await deleteOptionGroup('g1');

    expect(pathOf(fetchMock.mock.calls[0][0])).toBe('/option-groups/g1');
    expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
  });
});

describe('setTenantLicense', () => {
  it('hace POST al endpoint de licencia con la acción y los días, y devuelve el tenant actualizado', async () => {
    const updated = {
      tenant_id: 't1',
      name: 'Acme',
      slug: 'acme',
      is_active: true,
      created_at: '2026-01-01T00:00:00.000Z',
      license_type: 'demo',
      license_expires_at: '2026-01-24T12:00:00.000Z',
    };
    const fetchMock = respond(200, updated);
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await setTenantLicense('t1', { action: 'demo', days: 14 });

    const [url, init] = fetchMock.mock.calls[0];
    expect(pathOf(url)).toBe('/tenants/t1/license');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ action: 'demo', days: 14 });
    expect(result).toEqual(updated);
  });

  it('envía expires_at en set_date', async () => {
    const fetchMock = respond(200, { tenant_id: 't1' });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await setTenantLicense('t1', { action: 'set_date', expires_at: '2026-02-01T02:59:59.999Z' });

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init.body))).toEqual({ action: 'set_date', expires_at: '2026-02-01T02:59:59.999Z' });
  });
});

describe('store delivery settings API', () => {
  const baseStore = {
    store_id: 's1',
    name: 'Palermo',
    whatsapp_number: null,
    self_order_url: 'http://localhost:8081/local1/palermo',
    timezone: 'America/Argentina/Buenos_Aires',
  };

  it('getStore completa modos, envío y horarios ausentes con los defaults', async () => {
    globalThis.fetch = respond(200, baseStore) as unknown as typeof fetch;

    const store = await getStore('s1');

    expect(store).toMatchObject({
      dine_in_enabled: true,
      pickup_enabled: false,
      delivery_enabled: false,
      shipping_amount: null,
      opening_hours: [],
    });
  });

  it('getStore normaliza la respuesta nueva y descarta valores inválidos', async () => {
    globalThis.fetch = respond(200, {
      ...baseStore,
      dine_in_enabled: false,
      pickup_enabled: true,
      delivery_enabled: true,
      shipping_amount: '500.00',
      opening_hours: [
        { days: 31, start: '08:00', end: '20:00' },
        { days: 0, start: '08:00', end: '12:00' },
      ],
    }) as unknown as typeof fetch;

    const store = await getStore('s1');

    expect(store).toMatchObject({
      dine_in_enabled: false,
      pickup_enabled: true,
      delivery_enabled: true,
      shipping_amount: '500.00',
      opening_hours: [{ days: 31, start: '08:00', end: '20:00' }],
    });
  });

  it('updateStore envía los campos nuevos y normaliza la respuesta', async () => {
    const fetchMock = respond(200, {
      ...baseStore,
      dine_in_enabled: true,
      pickup_enabled: false,
      delivery_enabled: true,
      shipping_amount: null,
      opening_hours: [],
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const store = await updateStore('s1', {
      delivery_enabled: true,
      shipping_amount: null,
      opening_hours: [{ days: 31, start: '08:00', end: '20:00' }],
    });

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init.body))).toEqual({
      delivery_enabled: true,
      shipping_amount: null,
      opening_hours: [{ days: 31, start: '08:00', end: '20:00' }],
    });
    expect(store.delivery_enabled).toBe(true);
    expect(store.opening_hours).toEqual([]);
  });
});

describe('orders delivery fields API', () => {
  const oldSummary = {
    order_id: 'o1',
    order_number: 1,
    status: 'generada',
    customer_name: 'Ana',
    note: null,
    total: '1500.00',
    items_count: 2,
    source_screen: null,
    created_at: '2026-12-07T12:00:00.000Z',
    payment: { method: 'cash', status: 'pendiente' },
  };

  it('listOrders normaliza órdenes viejas con nulls y conserva los campos nuevos', async () => {
    const fetchMock = respond(200, {
      data: [
        oldSummary,
        { ...oldSummary, order_id: 'o2', delivery_mode: 'envio', table_number: null, shipping_amount: '500.00' },
      ],
      meta: { page: 1, limit: 20, total: 2 },
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const { data } = await listOrders('s1', { page: 1 });

    expect(data[0]).toMatchObject({ delivery_mode: null, table_number: null, shipping_amount: null });
    expect(data[1]).toMatchObject({ delivery_mode: 'envio', table_number: null, shipping_amount: '500.00' });
  });

  it('getOrder arma delivery anidado o null y tolera órdenes viejas', async () => {
    globalThis.fetch = respond(200, {
      ...oldSummary,
      delivery_mode: 'envio',
      table_number: null,
      shipping_amount: '500.00',
      delivery: { address: 'Av. Santa Fe 1234', floor: 'Piso 3', phone: '11 2345-6789' },
      items: [],
    }) as unknown as typeof fetch;

    const detail = await getOrder('o1');
    expect(detail.delivery).toEqual({ address: 'Av. Santa Fe 1234', floor: 'Piso 3', phone: '11 2345-6789' });

    globalThis.fetch = respond(200, { ...oldSummary, items: [] }) as unknown as typeof fetch;
    const old = await getOrder('o1');
    expect(old).toMatchObject({ delivery_mode: null, table_number: null, shipping_amount: null, delivery: null });
  });

  it('listBoardOrders pide view=board, normaliza ítems y pago y descarta estados no activos', async () => {
    const fetchMock = respond(200, {
      data: [
        {
          order_id: 'o1',
          order_number: 12,
          store_id: 's1',
          status: 'en_preparacion',
          customer_name: 'Ana',
          note: null,
          total: '1500.00',
          delivery_mode: 'en_el_local',
          table_number: '4',
          payment: { method: 'cash', status: 'pendiente' },
          created_at: '2026-12-29T12:00:00.000Z',
          status_changed_at: '2026-12-29T12:05:00.000Z',
          items: [
            { line_number: 1, line_type: 'product', parent_line_number: null, group_name: null, product_name: 'Café', quantity: 2 },
            { line_number: 2, line_type: 'option', parent_line_number: 1, group_name: 'Leche', product_name: 'Deslactosada', quantity: 2 },
          ],
        },
        { order_id: 'o2', order_number: 13, store_id: 's1', status: 'entregada', items: [] },
        {
          order_id: 'o3',
          order_number: 14,
          store_id: 's1',
          status: 'generada',
          customer_name: null,
          note: 'Sin azúcar',
          total: '3500.00',
          delivery_mode: 'otro',
          table_number: null,
          payment: { method: 'raro', status: 'raro' },
          created_at: '2026-12-29T12:10:00.000Z',
          items: 'no-es-lista',
        },
      ],
      meta: { total: 2, older_active_count: 3 },
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await listBoardOrders('s1');

    const path = pathOf(fetchMock.mock.calls[0][0]);
    expect(path).toContain('/orders?');
    expect(path).toContain('store_id=s1');
    expect(path).toContain('view=board');
    expect(result.meta).toEqual({ total: 2, older_active_count: 3 });
    expect(result.data.map((o) => o.order_id)).toEqual(['o1', 'o3']);
    expect(result.data[0]).toMatchObject({
      status: 'en_preparacion',
      delivery_mode: 'en_el_local',
      table_number: '4',
      status_changed_at: '2026-12-29T12:05:00.000Z',
      payment: { method: 'cash', status: 'pendiente' },
    });
    expect(result.data[0].items).toHaveLength(2);
    expect(result.data[0].items[1]).toMatchObject({ line_type: 'option', parent_line_number: 1, group_name: 'Leche' });
    expect(result.data[1]).toMatchObject({
      note: 'Sin azúcar',
      delivery_mode: null,
      payment: { method: null, status: null },
      status_changed_at: '2026-12-29T12:10:00.000Z',
      items: [],
    });
  });

  it('listBoardOrders completa metadatos ausentes', async () => {
    globalThis.fetch = respond(200, { data: [] }) as unknown as typeof fetch;
    expect((await listBoardOrders('s1')).meta).toEqual({ total: 0, older_active_count: 0 });
  });

  it('createOrder envía los campos de entrega y normaliza la orden creada', async () => {
    const fetchMock = respond(201, {
      ...oldSummary,
      store: { name: 'Palermo', slug: 'palermo' },
      delivery_mode: 'envio',
      table_number: null,
      shipping_amount: '500.00',
      items: [],
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const created = await createOrder('s1', {
      items: [{ product_id: 'p1', quantity: 1 }],
      delivery_mode: 'envio',
      delivery_address: 'Av. Santa Fe 1234',
      delivery_phone: '11 2345-6789',
    });

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init.body))).toEqual({
      store_id: 's1',
      items: [{ product_id: 'p1', quantity: 1 }],
      delivery_mode: 'envio',
      delivery_address: 'Av. Santa Fe 1234',
      delivery_phone: '11 2345-6789',
    });
    expect(created).toMatchObject({ delivery_mode: 'envio', table_number: null, shipping_amount: '500.00' });
  });
});
