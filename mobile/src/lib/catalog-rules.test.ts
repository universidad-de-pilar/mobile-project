import {
  activeCategoryAt,
  catalogColumns,
  catalogRows,
  catalogSections,
  chunkRows,
  navScrollX,
  normalizeSearchText,
  productMatchesQuery,
  productsForCategory,
  visibleCategories,
} from './catalog-rules';

const product = (id: string) => ({
  product_id: id,
  name: id,
  description: null,
  price: '1.00',
  image_url: null,
  tags: [],
  slots: [],
  prices: [],
  option_groups: [],
  combo: null,
});

const categories = [
  { category_id: 'a', name: 'Bebidas', products: [product('p1'), product('p2')], slots: [] },
  { category_id: 'b', name: 'Vacia', products: [], slots: [] },
  { category_id: 'c', name: 'Comidas', products: [product('p3')], slots: [] },
];

describe('visibleCategories', () => {
  it('drops categories without products', () => {
    expect(visibleCategories(categories).map((c) => c.category_id)).toEqual(['a', 'c']);
  });
});

describe('productsForCategory', () => {
  it('returns the products of the active category', () => {
    expect(productsForCategory(categories, 'c').map((p) => p.product_id)).toEqual(['p3']);
  });

  it('falls back to the first visible category for an unknown id', () => {
    expect(productsForCategory(categories, 'zzz').map((p) => p.product_id)).toEqual(['p1', 'p2']);
    expect(productsForCategory(categories, null).map((p) => p.product_id)).toEqual(['p1', 'p2']);
  });

  it('returns nothing when there are no visible categories', () => {
    expect(productsForCategory([categories[1]], null)).toEqual([]);
  });
});

describe('catalogColumns', () => {
  it.each([
    ['row', false, false, 1],
    ['large', false, true, 3],
    ['compact', false, true, 3],
    ['row', true, false, 1],
    ['row', true, true, 1],
    ['grid', false, false, 2],
    ['grid', false, true, 4],
    ['grid', true, false, 2],
    ['grid', true, true, 2],
  ])('%s (phoneLayout %s, wide %s) => %i columns', (cardVariant, phoneLayout, wide, expected) => {
    expect(catalogColumns({ cardVariant, phoneLayout, wide })).toBe(expected);
  });
});

describe('chunkRows', () => {
  it('splits in rows of N and pads the last one with null', () => {
    expect(chunkRows([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5, null]]);
    expect(chunkRows([1, 2, 3, 4], 2)).toEqual([[1, 2], [3, 4]]);
    expect(chunkRows([], 2)).toEqual([]);
  });

  it('never returns an empty row size', () => {
    expect(chunkRows([1, 2], 0)).toEqual([[1], [2]]);
  });
});

describe('búsqueda en la carta', () => {
  const withDescription = (id: string, name: string, description: string | null) => ({
    ...product(id),
    name,
    description,
  });
  const searchCategories = [
    {
      category_id: 'bebidas',
      name: 'Bebidas',
      slots: [],
      products: [
        withDescription('p1', 'Agua mineral 500 ml', 'Sin gas'),
        withDescription('p2', 'Café con leche', null),
      ],
    },
    {
      category_id: 'comidas',
      name: 'Comidas',
      slots: [],
      products: [withDescription('p3', 'Empanada de carne', 'Jugosa, al horno')],
    },
    { category_id: 'vacia', name: 'Postres', slots: [], products: [] },
  ];

  it('normaliza mayúsculas, tildes y espacios', () => {
    expect(normalizeSearchText('  CAFÉ   con   LECHE ')).toBe('cafe con leche');
    expect(normalizeSearchText('Ñoquis')).toBe('noquis');
  });

  it('encuentra por nombre o descripción sin distinguir mayúsculas ni diacríticos', () => {
    expect(productMatchesQuery(withDescription('x', 'Café con leche', null), '  CAFE ')).toBe(true);
    expect(productMatchesQuery(withDescription('x', 'Agua', 'Sin gas'), 'SIN GÁS')).toBe(true);
    expect(productMatchesQuery(withDescription('x', 'Agua', 'Sin gas'), 'vino')).toBe(false);
    expect(productMatchesQuery(withDescription('x', 'Agua', null), '   ')).toBe(true);
  });

  it('filtra productos, oculta categorías vacías y conserva el orden', () => {
    expect(catalogSections(searchCategories, 'cafe').map((s) => s.category.category_id)).toEqual(['bebidas']);
    expect(catalogSections(searchCategories, 'cafe')[0].products.map((p) => p.product_id)).toEqual(['p2']);
    expect(catalogSections(searchCategories, 'horno').map((s) => s.category.category_id)).toEqual(['comidas']);
    expect(catalogSections(searchCategories, '').map((s) => s.category.category_id)).toEqual(['bebidas', 'comidas']);
    expect(catalogSections(searchCategories, 'zzz')).toEqual([]);
  });

  it('arma filas continuas con título por sección y filas rellenadas', () => {
    const sections = catalogSections(searchCategories, '');
    const rows = catalogRows(sections, 2, '');
    expect(rows.map((r) => r.kind)).toEqual(['section', 'products', 'section', 'products']);
    expect(rows[0]).toMatchObject({ kind: 'section', categoryId: 'bebidas' });
    expect(rows[1]).toMatchObject({ kind: 'products', categoryId: 'bebidas', items: [expect.objectContaining({ product_id: 'p1' }), expect.objectContaining({ product_id: 'p2' })] });
    expect(rows[3]).toMatchObject({ kind: 'products', categoryId: 'comidas', items: [expect.objectContaining({ product_id: 'p3' }), null] });
  });

  it('agrega una fila de vacío con el texto recortado solo si hay búsqueda sin resultados', () => {
    expect(catalogRows([], 2, '  zzz  ')).toEqual([{ kind: 'empty', key: 'empty', query: 'zzz' }]);
    expect(catalogRows([], 2, '   ')).toEqual([]);
  });

  it('centra la categoría activa en la barra horizontal sin pasarse del inicio', () => {
    expect(navScrollX(200, 100, 300)).toBe(100);
    expect(navScrollX(0, 100, 300)).toBe(0);
    expect(navScrollX(50, 400, 300)).toBe(50);
    expect(navScrollX(50, 100, 0)).toBe(0);
  });

  it('resuelve la categoría activa según los títulos medidos', () => {
    const offsets = new Map([
      ['a', 100],
      ['b', 400],
      ['c', 700],
    ]);
    expect(activeCategoryAt(offsets, ['a', 'b', 'c'], 0)).toBeNull();
    expect(activeCategoryAt(offsets, ['a', 'b', 'c'], 100)).toBe('a');
    expect(activeCategoryAt(offsets, ['a', 'b', 'c'], 398)).toBe('a');
    expect(activeCategoryAt(offsets, ['a', 'b', 'c'], 400)).toBe('b');
    expect(activeCategoryAt(offsets, ['a', 'b', 'c'], 900)).toBe('c');
    expect(activeCategoryAt(new Map([['b', 400]]), ['a', 'b'], 500)).toBe('b');
  });
});