import { ApiError } from './api';
import type { Product } from './admin-api';
import {
  MAX_MENU_ITEMS,
  SIN_CATEGORIA,
  addProductsToGroups,
  buildAdminCatalog,
  duplicateCategoryNameMessage,
  effectiveCategoryName,
  filterMenuCandidates,
  groupMenuCandidates,
  groupMenuItems,
  groupsStartExpanded,
  menuCategoryRefs,
  menuErrorMessage,
  menuGroupKey,
  menuItemLimitMessage,
  menuItemsDirty,
  menuOrphanItems,
  menuSelectionLimitMessage,
  moveMenuCategory,
  moveMenuItem,
  removeMenuCategory,
  removeMenuItem,
  removesCategoryWithLastItem,
  resolveSelectedGroup,
  selectionAfterRemoval,
  setCategoryDisplayName,
  storesReassigned,
  storesRemoved,
  toMenuItemsPayload,
  validateMenuCategoryName,
  validateMenuName,
  type CategoryRef,
  type MenuCategoryRef,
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
  product_type: 'simple',
  tags: [],
  slots: [],
  prices: [],
  option_groups: [],
  combo: null,
  ...over,
});

const item = (id: string): { product_id: string; name: string; sort_order: number } => ({
  product_id: id,
  name: id,
  sort_order: 0,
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
    expect(menuErrorMessage(new ApiError(404, 'CATEGORY_NOT_FOUND', 'x'))).toBe('Una de las categorías ya no existe.');
    expect(menuErrorMessage(new ApiError(404, 'STORE_NOT_FOUND', 'x'))).toBe('Uno de los locales ya no existe.');
    expect(menuErrorMessage(new ApiError(409, 'MENU_CATEGORY_NAME_TAKEN', 'x'))).toBe(
      'Ese nombre de categoría ya se usa en el menú. Elegí otro.',
    );
    expect(menuErrorMessage(new ApiError(409, 'STORE_HAS_MENU', 'x'))).toBe('Otro menú se quedó con ese local. Volvé a intentar.');
    expect(menuErrorMessage(new ApiError(400, null, 'x'))).toBe('Revisá el nombre de las categorías y la lista de productos.');
    expect(menuErrorMessage(new ApiError(403, null, 'x'))).toBe('No tenés permiso para esta acción.');
    expect(menuErrorMessage(new ApiError(0, null, 'x'))).toBe('No se pudo conectar con el servidor.');
    expect(menuErrorMessage(new Error('x'))).toBe('No se pudo guardar el menú.');
  });
});

const cat = (id: string, name: string, sort_order: number): CategoryRef => ({ category_id: id, name, sort_order });

const mcat = (id: string, name: string, sort_order: number, display_name: string | null = null): MenuCategoryRef => ({
  category_id: id,
  name,
  display_name,
  sort_order,
});

const catalog = [
  make('agua', { category_id: 'c2', name: 'Agua' }),
  make('vino', { category_id: 'c2', name: 'Vino' }),
  make('milanesa', { category_id: 'c1', name: 'Milanesa' }),
  make('flan', { category_id: 'c1', name: 'Flan' }),
];

// Categorías del tenant en un orden y del menú en otro: manda el del menú.
const tenantCategories = [cat('c1', 'Comidas', 1), cat('c2', 'Bebidas', 2)];
const menuCategories = [mcat('c2', 'Bebidas', 0), mcat('c1', 'Comidas', 1)];

const group = (
  category_id: string | null,
  tenant_name: string,
  items: { product_id: string; name: string; sort_order: number }[],
  over: Partial<MenuGroup> = {},
): MenuGroup => ({
  category_id,
  tenant_name,
  name: tenant_name,
  display_name: null,
  items,
  ...over,
});

describe('effectiveCategoryName', () => {
  it('uses the menu override and falls back to the tenant name', () => {
    expect(effectiveCategoryName({ name: 'Bebidas', display_name: 'Tragos' })).toBe('Tragos');
    expect(effectiveCategoryName({ name: 'Bebidas', display_name: '  ' })).toBe('Bebidas');
    expect(effectiveCategoryName({ name: 'Bebidas', display_name: null })).toBe('Bebidas');
  });
});

describe('validateMenuCategoryName', () => {
  it('accepts empty (tenant name) and limits the override to 80 trimmed characters', () => {
    expect(validateMenuCategoryName('')).toBeNull();
    expect(validateMenuCategoryName('   ')).toBeNull();
    expect(validateMenuCategoryName('a'.repeat(81))).toBe('El nombre de la categoría admite hasta 80 caracteres.');
    expect(validateMenuCategoryName(' Bebidas sin alcohol ')).toBeNull();
  });
});

describe('menuCategoryRefs', () => {
  it('keeps the menu order and appends tenant categories not in the menu at the end', () => {
    const refs = menuCategoryRefs([mcat('c1', 'Comidas', 3)], [
      cat('c3', 'Postres', 1),
      cat('c1', 'Comidas', 1),
      cat('c2', 'Bebidas', 2),
    ]);

    expect(refs.map((ref) => ref.category_id)).toEqual(['c1', 'c3', 'c2']);
    // Las nuevas quedan después del mayor orden del menú y sin nombre propio.
    expect(refs.slice(1).map((ref) => ref.sort_order)).toEqual([4, 5]);
    expect(refs.slice(1).map((ref) => ref.display_name)).toEqual([null, null]);
  });

  it('leaves an empty menu with the tenant order', () => {
    const refs = menuCategoryRefs([], tenantCategories);
    expect(refs.map((ref) => ref.category_id)).toEqual(['c1', 'c2']);
  });
});

describe('groupMenuItems', () => {
  it('groups by the menu order, not the tenant one', () => {
    const groups = groupMenuItems([item('flan'), item('agua'), item('milanesa')], menuCategories, catalog);

    expect(groups.map((g) => g.name)).toEqual(['Bebidas', 'Comidas']);
    expect(groups[0].items.map((i) => i.product_id)).toEqual(['agua']);
    expect(groups[1].items.map((i) => i.product_id)).toEqual(['flan', 'milanesa']);
  });

  it('shows the menu display name and keeps the tenant name for reference', () => {
    const groups = groupMenuItems([item('agua')], [mcat('c2', 'Bebidas', 0, 'Tragos')], catalog);

    expect(groups[0]).toMatchObject({ tenant_name: 'Bebidas', name: 'Tragos', display_name: 'Tragos' });
  });

  it('puts products with an unknown category last as "Sin categoría"', () => {
    const odd = make('misterio', { category_id: 'c99', name: 'Misterio' });
    const groups = groupMenuItems([item('misterio'), item('flan')], menuCategories, [...catalog, odd]);

    expect(groups.at(-1)).toMatchObject({ category_id: null, name: SIN_CATEGORIA, tenant_name: SIN_CATEGORIA });
    expect(groups.at(-1)?.items.map((i) => i.product_id)).toEqual(['misterio']);
  });

  it('falls back to "Sin categoría" when the product is missing from the catalog', () => {
    const groups = groupMenuItems([item('fantasma')], menuCategories, catalog);

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ category_id: null, name: SIN_CATEGORIA });
  });

  it('omits menu categories without products', () => {
    const groups = groupMenuItems([item('agua')], [...menuCategories, mcat('c3', 'Postres', 2)], catalog);

    expect(groups.map((g) => g.name)).toEqual(['Bebidas']);
  });

  it('shows a category created by its first product at the end', () => {
    const refs = menuCategoryRefs([mcat('c1', 'Comidas', 0)], [cat('c9', 'Postres', 1), cat('c1', 'Comidas', 0)]);
    const postre = make('helado', { category_id: 'c9', name: 'Helado' });

    const groups = groupMenuItems([item('flan'), item('helado')], refs, [...catalog, postre]);

    expect(groups.map((g) => g.name)).toEqual(['Comidas', 'Postres']);
    expect(groups.at(-1)?.items.map((i) => i.product_id)).toEqual(['helado']);
  });
});

describe('toMenuItemsPayload', () => {
  it('sends categories in menu order, products in internal order and trims the name', () => {
    const groups: MenuGroup[] = [
      group('c1', 'Comidas', [item('flan')], { name: 'Comidas', display_name: '  ' }),
      group('c2', 'Bebidas', [item('agua'), item('vino')], { name: 'Bebidas', display_name: '  Tragos fríos  ' }),
    ];

    expect(toMenuItemsPayload(groups)).toEqual([
      { category_id: 'c1', display_name: null, product_ids: ['flan'] },
      { category_id: 'c2', display_name: 'Tragos fríos', product_ids: ['agua', 'vino'] },
    ]);
  });

  it('skips orphan groups and empty groups (the backend rejects both)', () => {
    const groups: MenuGroup[] = [
      group('c1', 'Comidas', [item('flan')]),
      group(null, SIN_CATEGORIA, [item('misterio')]),
      group('c2', 'Bebidas', []),
    ];

    expect(toMenuItemsPayload(groups)).toEqual([{ category_id: 'c1', display_name: null, product_ids: ['flan'] }]);
  });
});

describe('menuItemsDirty', () => {
  const saved: MenuGroup[] = [
    group('c1', 'Comidas', [item('flan'), item('milanesa')]),
    group('c2', 'Bebidas', [item('agua')], { name: 'Tragos', display_name: 'Tragos' }),
  ];

  it('is clean when nothing changed', () => {
    expect(menuItemsDirty(saved.map((g) => ({ ...g, items: [...g.items] })), saved)).toBe(false);
  });

  it('detects a moved product or category', () => {
    expect(menuItemsDirty(moveMenuItem(saved, 'c1', 0, 1), saved)).toBe(true);
    expect(menuItemsDirty(moveMenuCategory(saved, 'c2', -1), saved)).toBe(true);
  });

  it('detects added and removed products', () => {
    const added = addProductsToGroups(saved, [make('vino', { category_id: 'c2' })], tenantCategories).groups;
    expect(menuItemsDirty(added, saved)).toBe(true);
    expect(menuItemsDirty(removeMenuItem(saved, 'c1', 'flan'), saved)).toBe(true);
  });

  it('detects a changed display name', () => {
    expect(menuItemsDirty(setCategoryDisplayName(saved, 'c1', 'Platos'), saved)).toBe(true);
  });

  it('ignores surrounding whitespace and treats an empty name like null', () => {
    expect(menuItemsDirty(setCategoryDisplayName(saved, 'c2', '  Tragos '), saved)).toBe(false);
    expect(menuItemsDirty(setCategoryDisplayName(saved, 'c1', ''), saved)).toBe(false);
    expect(menuItemsDirty(setCategoryDisplayName(saved, 'c1', '   '), saved)).toBe(false);
  });

  // Limitación conocida: los productos sin categoría no van en el payload, quitarlos no cuenta.
  it('ignores removing an uncategorized product (known limitation: not part of the payload)', () => {
    const withOrphan = [...saved, group(null, SIN_CATEGORIA, [item('misterio')])];
    expect(menuItemsDirty(removeMenuItem(withOrphan, null, 'misterio'), withOrphan)).toBe(false);
  });
});

describe('resolveSelectedGroup', () => {
  const groups = [group('c1', 'Comidas', [item('flan')]), group(null, SIN_CATEGORIA, [item('misterio')])];

  it('keeps a key that is still in the menu', () => {
    expect(resolveSelectedGroup(groups, menuGroupKey(null))).toBe(menuGroupKey(null));
  });

  it('falls back to the first group when the key is missing', () => {
    expect(resolveSelectedGroup(groups, 'c9')).toBe('c1');
    expect(resolveSelectedGroup(groups, null)).toBe('c1');
  });

  it('returns null without groups', () => {
    expect(resolveSelectedGroup([], 'c1')).toBeNull();
  });
});

describe('selectionAfterRemoval', () => {
  const groups = [group('c1', 'Comidas', []), group('c2', 'Bebidas', []), group('c3', 'Postres', [])];

  it('selects the next category when removing one in the middle', () => {
    expect(selectionAfterRemoval(groups, 'c2')).toBe('c3');
  });

  it('selects the previous category when removing the last one', () => {
    expect(selectionAfterRemoval(groups, 'c3')).toBe('c2');
  });

  it('returns null when removing the only category', () => {
    expect(selectionAfterRemoval([groups[0]], 'c1')).toBeNull();
  });
});

describe('menuOrphanItems', () => {
  it('returns the products that cannot be saved for lack of a valid category', () => {
    const groups = [group('c1', 'Comidas', [item('flan')]), group(null, SIN_CATEGORIA, [item('misterio')])];

    expect(menuOrphanItems(groups).map((i) => i.product_id)).toEqual(['misterio']);
    expect(menuOrphanItems([group('c1', 'Comidas', [item('flan')])])).toEqual([]);
  });
});

describe('removesCategoryWithLastItem', () => {
  const groups = [group('c1', 'Comidas', [item('flan')]), group('c2', 'Bebidas', [item('agua'), item('vino')])];

  it('detects when removing a product empties its category (loses its own name and position)', () => {
    expect(removesCategoryWithLastItem(groups, 'c1', 'flan')).toBe(true);
    expect(removesCategoryWithLastItem(groups, 'c2', 'agua')).toBe(false);
    expect(removesCategoryWithLastItem(groups, 'c2', 'vino')).toBe(false);
  });

  it('ignores the orphan group and unknown categories or products', () => {
    expect(removesCategoryWithLastItem(groups, null, 'misterio')).toBe(false);
    expect(removesCategoryWithLastItem(groups, 'c9', 'flan')).toBe(false);
    expect(removesCategoryWithLastItem(groups, 'c1', 'vino')).toBe(false);
  });
});

describe('moveMenuCategory', () => {
  const groups = [group('c1', 'Comidas', [item('flan')]), group('c2', 'Bebidas', [item('agua')]), group(null, SIN_CATEGORIA, [item('misterio')])];

  it('moves a whole category up and down', () => {
    expect(moveMenuCategory(groups, 'c2', -1).map((g) => g.category_id)).toEqual(['c2', 'c1', null]);
    expect(moveMenuCategory(groups, 'c1', 1).map((g) => g.category_id)).toEqual(['c2', 'c1', null]);
  });

  it('does nothing at the edges or when trying to cross "Sin categoría"', () => {
    expect(moveMenuCategory(groups, 'c1', -1)).toEqual(groups);
    expect(moveMenuCategory(groups, 'c2', 1)).toEqual(groups);
    expect(moveMenuCategory(groups, null, -1)).toEqual(groups);
  });

  it('does not mutate the input', () => {
    moveMenuCategory(groups, 'c2', -1);
    expect(groups.map((g) => g.category_id)).toEqual(['c1', 'c2', null]);
  });
});

describe('removeMenuCategory', () => {
  const groups = [group('c1', 'Comidas', [item('flan'), item('milanesa')]), group('c2', 'Bebidas', [item('agua')])];

  it('removes the category with all its products', () => {
    expect(removeMenuCategory(groups, 'c1').map((g) => g.category_id)).toEqual(['c2']);
  });

  it('ignores the orphan group and unknown ids', () => {
    expect(removeMenuCategory(groups, null)).toEqual(groups);
    expect(removeMenuCategory(groups, 'c9')).toEqual(groups);
  });
});

describe('setCategoryDisplayName', () => {
  const groups = [group('c1', 'Comidas', [item('flan')]), group('c2', 'Bebidas', [item('agua')])];

  it('sets the effective name with trim and keeps the raw draft', () => {
    const next = setCategoryDisplayName(groups, 'c2', '  Tragos  ');

    expect(next[1]).toMatchObject({ name: 'Tragos', display_name: '  Tragos  ', tenant_name: 'Bebidas' });
    expect(next[0]).toBe(groups[0]);
  });

  it('goes back to the tenant name when cleared', () => {
    expect(setCategoryDisplayName(groups, 'c2', '').at(1)).toMatchObject({ name: 'Bebidas', display_name: '' });
    expect(setCategoryDisplayName(groups, 'c2', null).at(1)).toMatchObject({ name: 'Bebidas', display_name: null });
  });

  it('ignores the orphan group and unknown ids', () => {
    expect(setCategoryDisplayName(groups, null, 'x')).toEqual(groups);
    expect(setCategoryDisplayName(groups, 'c9', 'x')).toEqual(groups);
  });
});

describe('duplicateCategoryNameMessage', () => {
  it('blocks names that repeat ignoring case, including overrides against tenant names', () => {
    const groups = [group('c1', 'Bebidas', [item('agua')]), group('c2', 'Comidas', [item('flan')], { name: 'bebidas' })];

    expect(duplicateCategoryNameMessage(groups)).toContain('"bebidas"');
    expect(duplicateCategoryNameMessage([group('c1', 'Bebidas', [item('agua')])])).toBeNull();
  });

  it('ignores the orphan group, which is not saved', () => {
    const groups = [group('c1', 'Bebidas', [item('agua')]), group(null, 'Bebidas', [item('misterio')])];

    expect(duplicateCategoryNameMessage(groups)).toBeNull();
  });
});

describe('moveMenuItem', () => {
  const groups = groupMenuItems([item('flan'), item('milanesa'), item('agua')], menuCategories, catalog);

  it('moves inside the category only', () => {
    const moved = moveMenuItem(groups, 'c1', 1, -1);

    expect(moved[1].items.map((i) => i.product_id)).toEqual(['milanesa', 'flan']);
    expect(moved[0].items.map((i) => i.product_id)).toEqual(['agua']);
  });

  it('does nothing at the edges of the category', () => {
    expect(moveMenuItem(groups, 'c1', 0, -1)).toEqual(groups);
    expect(moveMenuItem(groups, 'c1', 1, 1)).toEqual(groups);
  });
});

describe('removeMenuItem', () => {
  it('removes from its category and drops the group when it empties', () => {
    const groups = groupMenuItems([item('flan'), item('milanesa'), item('agua')], menuCategories, catalog);

    const withoutAgua = removeMenuItem(groups, 'c2', 'agua');
    expect(withoutAgua.map((g) => g.name)).toEqual(['Comidas']);

    const withoutFlan = removeMenuItem(groups, 'c1', 'flan');
    expect(withoutFlan[1].items.map((i) => i.product_id)).toEqual(['milanesa']);
  });
});

describe('menuSelectionLimitMessage', () => {
  it('reports zero available when the menu is already full', () => {
    expect(menuSelectionLimitMessage(0)).toBe(
      `Un menú admite hasta ${MAX_MENU_ITEMS} productos. Quitá algunos antes de agregar otros.`,
    );
  });
});

describe('addProductsToGroups', () => {
  it('appends the first product of a new category at the end, with the tenant name', () => {
    const groups = [group('c1', 'Comidas', [item('flan')], { display_name: 'Casero', name: 'Casero' })];
    const chosen = [make('vino', { category_id: 'c2', name: 'Vino' })];

    const result = addProductsToGroups(groups, chosen, tenantCategories);

    expect(result.error).toBeNull();
    expect(result.added).toBe(1);
    expect(result.groups.map((g) => g.category_id)).toEqual(['c1', 'c2']);
    expect(result.groups[0]).toMatchObject({ name: 'Casero', display_name: 'Casero' });
    expect(result.groups[1]).toMatchObject({ tenant_name: 'Bebidas', name: 'Bebidas', display_name: null });
    expect(result.groups[1].items.map((i) => i.product_id)).toEqual(['vino']);
  });

  it('appends to the end of an existing category and keeps edited names', () => {
    const groups = [group('c2', 'Bebidas', [item('agua')], { display_name: 'Tragos', name: 'Tragos' })];

    const result = addProductsToGroups(groups, [make('vino', { category_id: 'c2', name: 'Vino' })], tenantCategories);

    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].items.map((i) => i.product_id)).toEqual(['agua', 'vino']);
    expect(result.groups[0].name).toBe('Tragos');
  });

  it('groups an unknown category last as "Sin categoría" and still counts the cap', () => {
    const groups = [group('c1', 'Comidas', [item('flan')])];
    const unknown = make('misterio', { category_id: 'c99', name: 'Misterio' });

    const result = addProductsToGroups(groups, [unknown], tenantCategories);

    expect(result.groups.at(-1)).toMatchObject({ category_id: null, name: SIN_CATEGORIA });
    expect(toMenuItemsPayload(result.groups)).toEqual([{ category_id: 'c1', display_name: null, product_ids: ['flan'] }]);
  });

  it('inserts a new category before "Sin categoría", which always stays last', () => {
    const groups = [group('c1', 'Comidas', [item('flan')]), group(null, SIN_CATEGORIA, [item('misterio')])];

    const result = addProductsToGroups(
      groups,
      [make('vino', { category_id: 'c2', name: 'Vino' })],
      tenantCategories,
    );

    expect(result.groups.map((g) => g.category_id)).toEqual(['c1', 'c2', null]);
    expect(result.groups.at(-1)?.items.map((i) => i.product_id)).toEqual(['misterio']);
  });

  it('adds nothing and says how many fit when the selection exceeds the cap', () => {
    const full = [group('c1', 'Comidas', Array.from({ length: MAX_MENU_ITEMS - 1 }, (_, index) => item(`p${index}`)))];

    const result = addProductsToGroups(
      full,
      [make('a', { category_id: 'c1' }), make('b', { category_id: 'c1' })],
      tenantCategories,
    );

    expect(result.added).toBe(0);
    expect(result.groups).toEqual(full);
    expect(result.error).toBe('La selección supera el tope: podés agregar 1 producto más.');
  });
});

describe('groupMenuCandidates', () => {
  it('groups in tenant catalog order, hides empty groups and leaves unknown categories last', () => {
    const products = [
      make('vino', { category_id: 'c2', name: 'Vino' }),
      make('misterio', { category_id: 'c99', name: 'Misterio' }),
    ];

    const groups = groupMenuCandidates(products, tenantCategories);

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
