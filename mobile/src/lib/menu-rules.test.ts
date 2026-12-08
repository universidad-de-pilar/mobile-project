import { ApiError } from './api';
import type { Product } from './admin-api';
import {
  MAX_MENU_ITEMS,
  SIN_CATEGORIA,
  addProductsToMenu,
  buildAdminCatalog,
  filterMenuCandidates,
  flattenMenuGroups,
  groupMenuCandidates,
  groupMenuItems,
  groupsStartExpanded,
  menuErrorMessage,
  menuItemLimitMessage,
  menuSelectionLimitMessage,
  moveMenuItem,
  removeMenuItem,
  storesReassigned,
  storesRemoved,
  validateMenuName,
  type CategoryRef,
  type MenuGroup,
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

const cat = (id: string, name: string, sort_order: number): CategoryRef => ({ category_id: id, name, sort_order });

// Categorías desordenadas a propósito: el agrupado debe imponer sort_order y luego nombre.
const categories = [cat('c2', 'Bebidas', 2), cat('c1', 'Comidas', 1)];
const catalog = [
  make('agua', { category_id: 'c2', name: 'Agua' }),
  make('vino', { category_id: 'c2', name: 'Vino' }),
  make('milanesa', { category_id: 'c1', name: 'Milanesa' }),
  make('flan', { category_id: 'c1', name: 'Flan' }),
];

const item = (id: string): { product_id: string; name: string; sort_order: number } => ({ product_id: id, name: id, sort_order: 0 });

describe('groupMenuItems', () => {
  it('groups by category in catalog order and keeps the item order inside each group', () => {
    const groups = groupMenuItems([item('flan'), item('agua'), item('milanesa')], categories, catalog);

    expect(groups.map((g) => g.name)).toEqual(['Comidas', 'Bebidas']);
    expect(groups[0].items.map((i) => i.product_id)).toEqual(['flan', 'milanesa']);
    expect(groups[1].items.map((i) => i.product_id)).toEqual(['agua']);
  });

  it('puts products with an unknown category last as "Sin categoría"', () => {
    const odd = make('misterio', { category_id: 'c99', name: 'Misterio' });
    const groups = groupMenuItems([item('misterio'), item('flan')], categories, [...catalog, odd]);

    expect(groups.at(-1)).toMatchObject({ category_id: null, name: SIN_CATEGORIA });
    expect(groups.at(-1)?.items.map((i) => i.product_id)).toEqual(['misterio']);
  });

  it('falls back to "Sin categoría" when the product is missing from the catalog', () => {
    const groups = groupMenuItems([item('fantasma')], categories, catalog);

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ category_id: null, name: SIN_CATEGORIA });
  });
});

describe('flattenMenuGroups', () => {
  it('returns the full list ordered by category and reindexes sort_order', () => {
    const groups: MenuGroup[] = [
      { category_id: 'c1', name: 'Comidas', items: [item('flan'), item('milanesa')] },
      { category_id: null, name: SIN_CATEGORIA, items: [item('misterio')] },
    ];

    expect(flattenMenuGroups(groups).map((i) => [i.product_id, i.sort_order])).toEqual([
      ['flan', 0],
      ['milanesa', 1],
      ['misterio', 2],
    ]);
  });
});

describe('moveMenuItem', () => {
  const groups = groupMenuItems([item('flan'), item('milanesa'), item('agua')], categories, catalog);

  it('moves inside the category only', () => {
    const moved = moveMenuItem(groups, 'c1', 1, -1);

    expect(moved[0].items.map((i) => i.product_id)).toEqual(['milanesa', 'flan']);
    expect(moved[1].items.map((i) => i.product_id)).toEqual(['agua']);
  });

  it('does nothing at the edges of the category', () => {
    expect(moveMenuItem(groups, 'c1', 0, -1)).toEqual(groups);
    expect(moveMenuItem(groups, 'c1', 1, 1)).toEqual(groups);
  });
});

describe('removeMenuItem', () => {
  it('removes from its category and drops the group when it empties', () => {
    const groups = groupMenuItems([item('flan'), item('milanesa'), item('agua')], categories, catalog);

    const withoutAgua = removeMenuItem(groups, 'c2', 'agua');
    expect(withoutAgua.map((g) => g.name)).toEqual(['Comidas']);

    const withoutFlan = removeMenuItem(groups, 'c1', 'flan');
    expect(withoutFlan[0].items.map((i) => i.product_id)).toEqual(['milanesa']);
  });
});

describe('addProductsToMenu', () => {
  it('appends the chosen products at the end of their category and returns the ordered list', () => {
    const items = [item('flan'), item('agua')];
    const chosen = [make('milanesa', { category_id: 'c1', name: 'Milanesa' }), make('vino', { category_id: 'c2', name: 'Vino' })];

    const result = addProductsToMenu(items, chosen, categories, catalog);

    expect(result.error).toBeNull();
    expect(result.added).toBe(2);
    expect(result.items.map((i) => i.product_id)).toEqual(['flan', 'milanesa', 'agua', 'vino']);
  });

  it('ignores products already in the menu', () => {
    const result = addProductsToMenu([item('flan')], [make('flan', { category_id: 'c1' })], categories, catalog);

    expect(result.added).toBe(0);
    expect(result.items.map((i) => i.product_id)).toEqual(['flan']);
  });

  it('adds nothing and says how many fit when the selection exceeds the cap', () => {
    const items = Array.from({ length: MAX_MENU_ITEMS - 1 }, (_, index) => item(`p${index}`));
    const chosen = [make('a', { category_id: 'c1' }), make('b', { category_id: 'c1' })];

    const result = addProductsToMenu(items, chosen, categories, [...catalog, ...chosen]);

    expect(result.added).toBe(0);
    expect(result.items).toHaveLength(MAX_MENU_ITEMS - 1);
    expect(result.error).toBe(`La selección supera el tope: podés agregar 1 producto más.`);
  });

  it('reports zero available when the menu is already full', () => {
    const items = Array.from({ length: MAX_MENU_ITEMS }, (_, index) => item(`p${index}`));

    expect(menuSelectionLimitMessage(0)).toBe(
      `Un menú admite hasta ${MAX_MENU_ITEMS} productos. Quitá algunos antes de agregar otros.`,
    );
    expect(addProductsToMenu(items, [make('a', { category_id: 'c1' })], categories, catalog).error).toBe(
      menuSelectionLimitMessage(0),
    );
  });
});

describe('groupMenuCandidates', () => {
  it('groups in catalog order, hides empty groups and leaves unknown categories last', () => {
    const products = [
      make('vino', { category_id: 'c2', name: 'Vino' }),
      make('misterio', { category_id: 'c99', name: 'Misterio' }),
    ];

    const groups = groupMenuCandidates(products, categories);

    expect(groups.map((g) => g.name)).toEqual(['Bebidas', SIN_CATEGORIA]);
    expect(groups[0].products.map((p) => p.product_id)).toEqual(['vino']);
  });

  it('preserves the API order when sort_order ties (no client-side name collation)', () => {
    // La base ordena con su collation; el cliente no debe reordenar por nombre.
    const tied = [cat('c3', 'Postres', 1), cat('c1', 'avena', 1), cat('c2', 'Árabes', 1)];
    const products = [
      make('p3', { category_id: 'c3' }),
      make('p1', { category_id: 'c1' }),
      make('p2', { category_id: 'c2' }),
    ];

    expect(groupMenuCandidates(products, tied).map((g) => g.name)).toEqual(['Postres', 'avena', 'Árabes']);
  });

  it('marks the orphan group when a real category is also named "Sin categoría"', () => {
    const real = [cat('c1', SIN_CATEGORIA, 1)];
    const products = [make('ok', { category_id: 'c1' }), make('odd', { category_id: 'c99' })];

    expect(groupMenuCandidates(products, real).map((g) => g.name)).toEqual([
      SIN_CATEGORIA,
      `${SIN_CATEGORIA} (no encontrada)`,
    ]);
  });
});

describe('groupsStartExpanded', () => {
  it('opens small lists and folds the ones above the threshold', () => {
    expect(groupsStartExpanded(0)).toBe(true);
    expect(groupsStartExpanded(30)).toBe(true);
    expect(groupsStartExpanded(31)).toBe(false);
  });
});
