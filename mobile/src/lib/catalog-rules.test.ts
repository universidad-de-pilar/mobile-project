import { catalogColumns, chunkRows, productsForCategory, visibleCategories } from './catalog-rules';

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