import { ApiError } from './api';
import type { Product } from './admin-api';
import {
  MAX_MENU_ITEMS,
  buildAdminCatalog,
  filterMenuCandidates,
  menuErrorMessage,
  menuItemLimitMessage,
  storesReassigned,
  storesRemoved,
  validateMenuName,
} from './menu-rules';

const make = (id: string, over: Partial<Product> = {}): Product => ({
  product_id: id,
  category_id: 'c1',
  name: id,
  description: null,
  price: '1.00',
  image_url: null,
  sku: null,
  tags: [],
  slots: [],
  prices: [],
  ...over,
});

describe('validateMenuName', () => {
  it('requires a name and limits it to 80 characters like the API', () => {
    expect(validateMenuName('  ')).toBe('Ingresá el nombre.');
    expect(validateMenuName('a'.repeat(81))).toBe('El nombre admite hasta 80 caracteres.');
    expect(validateMenuName(' Menú Palermo ')).toBeNull();
  });
});

describe('menuItemLimitMessage', () => {
  it('only warns at the menu cap', () => {
    expect(menuItemLimitMessage(0)).toBeNull();
    expect(menuItemLimitMessage(MAX_MENU_ITEMS - 1)).toBeNull();
    expect(menuItemLimitMessage(MAX_MENU_ITEMS)).toBe(`Un menú admite hasta ${MAX_MENU_ITEMS} productos.`);
  });
});

describe('buildAdminCatalog', () => {
  it('keeps every tenant product and marks the ones offered by the active store', () => {
    const tenant = [make('agua', { name: 'Agua' }), make('pan', { name: 'Pan' }), make('vino', { name: 'Vino' })];
    const menu = [make('pan', { name: 'Pan', sold_out: true }), make('agua', { name: 'Agua', sold_out: false })];

    const catalog = buildAdminCatalog(tenant, menu);

    expect(catalog.map((p) => p.product_id)).toEqual(['agua', 'pan', 'vino']);
    expect(catalog.map((p) => p.in_menu)).toEqual([true, true, false]);
    expect(catalog[0].sold_out).toBe(false);
    expect(catalog[1].sold_out).toBe(true);
    // Fuera del menú: no hay estado de agotado en este local.
    expect(catalog[2].sold_out).toBeUndefined();
  });
});

describe('filterMenuCandidates', () => {
  const products = [make('a', { name: 'Café', sku: 'CAF-01' }), make('b', { name: 'Medialuna', sku: 'MED-02' }), make('c', { name: 'Tostado' })];

  it('hides the products already in the menu', () => {
    expect(filterMenuCandidates(products, ['a'], '').map((p) => p.product_id)).toEqual(['b', 'c']);
  });

  it('searches by name or SKU ignoring case and accents', () => {
    expect(filterMenuCandidates(products, [], 'CAFE').map((p) => p.product_id)).toEqual(['a']);
    expect(filterMenuCandidates(products, [], 'med-02').map((p) => p.product_id)).toEqual(['b']);
    expect(filterMenuCandidates(products, [], 'zzz')).toEqual([]);
  });
});

describe('storesReassigned', () => {
  const menuByStore = new Map([
    ['s1', 'menu-a'],
    ['s2', 'menu-b'],
  ]);

  it('lists the selected stores that belong to another menu', () => {
    expect(storesReassigned(['s1', 's2', 's3'], menuByStore, 'menu-a')).toEqual(['s2']);
    expect(storesReassigned([], menuByStore, 'menu-a')).toEqual([]);
  });
});

describe('storesRemoved', () => {
  const assigned = ['s1', 's2', 's3'];

  it('lists the assigned stores that are no longer selected', () => {
    expect(storesRemoved(['s1', 's3'], assigned)).toEqual(['s2']);
    expect(storesRemoved(['s1', 's2', 's3'], assigned)).toEqual([]);
    expect(storesRemoved([], assigned)).toEqual(assigned);
  });

  it('ignores new stores that were not assigned', () => {
    expect(storesRemoved(['s4'], assigned)).toEqual(assigned);
  });
});

describe('menuErrorMessage', () => {
  it('maps the menu contract errors', () => {
    expect(menuErrorMessage(new ApiError(404, 'MENU_NOT_FOUND', 'x'))).toBe('El menú ya no existe.');
    expect(menuErrorMessage(new ApiError(404, 'PRODUCT_NOT_FOUND', 'x'))).toBe('Uno de los productos ya no existe.');
    expect(menuErrorMessage(new ApiError(404, 'STORE_NOT_FOUND', 'x'))).toBe('Uno de los locales ya no existe.');
    expect(menuErrorMessage(new ApiError(409, 'STORE_HAS_MENU', 'x'))).toBe('Otro menú se quedó con ese local. Volvé a intentar.');
    expect(menuErrorMessage(new ApiError(400, null, 'x'))).toBe('Revisá el nombre y la lista de productos.');
    expect(menuErrorMessage(new ApiError(403, null, 'x'))).toBe('No tenés permiso para esta acción.');
    expect(menuErrorMessage(new ApiError(0, null, 'x'))).toBe('No se pudo conectar con el servidor.');
    expect(menuErrorMessage(new Error('x'))).toBe('No se pudo guardar el menú.');
  });
});
