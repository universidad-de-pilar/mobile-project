import type { CatalogCategory, PublicProduct } from './api';

export const visibleCategories = (categories: CatalogCategory[]) =>
  categories.filter((c) => c.products.length > 0);

/**
 * Columnas del listado: la grilla va de a 2 en celular y en la vista previa y de a 4
 * en web ancho; el resto de las tarjetas, 1 (3 en web ancho, 1 en la vista previa).
 */
export function catalogColumns(opts: { cardVariant: string; phoneLayout: boolean; wide: boolean }): number {
  if (opts.cardVariant === 'grid') return opts.phoneLayout ? 2 : opts.wide ? 4 : 2;
  return opts.phoneLayout ? 1 : opts.wide ? 3 : 1;
}

/** Filas de `columns` celdas; la última se completa con null para que las celdas no se estiren. */
export function chunkRows<T>(items: readonly T[], columns: number): (T | null)[][] {
  const size = Math.max(1, Math.floor(columns));
  const rows: (T | null)[][] = [];
  for (let i = 0; i < items.length; i += size) {
    const row: (T | null)[] = items.slice(i, i + size);
    while (row.length < size) row.push(null);
    rows.push(row);
  }
  return rows;
}

/** Products of the active category; an unknown or missing id falls back to the first visible one. */
export function productsForCategory(
  categories: CatalogCategory[],
  activeId: string | null,
): PublicProduct[] {
  const visible = visibleCategories(categories);
  return (visible.find((c) => c.category_id === activeId) ?? visible[0])?.products ?? [];
}

/** Minúsculas, sin diacríticos y con espacios colapsados para buscar en la carta. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const matchesQuery = (product: PublicProduct, normalizedQuery: string): boolean =>
  normalizeSearchText(product.name).includes(normalizedQuery) ||
  normalizeSearchText(product.description ?? '').includes(normalizedQuery);

/** `true` si el nombre o la descripción contienen el texto buscado (sin distinguir tildes ni mayúsculas). */
export function productMatchesQuery(product: PublicProduct, query: string): boolean {
  const normalized = normalizeSearchText(query);
  return normalized.length === 0 || matchesQuery(product, normalized);
}

export type CatalogSection = { category: CatalogCategory; products: PublicProduct[] };

/** Categorías visibles con sus productos que coinciden con la búsqueda; las vacías se ocultan. */
export function catalogSections(categories: readonly CatalogCategory[], query: string): CatalogSection[] {
  const normalized = normalizeSearchText(query);
  return visibleCategories([...categories]).flatMap((category) => {
    const products = normalized ? category.products.filter((product) => matchesQuery(product, normalized)) : category.products;
    return products.length > 0 ? [{ category, products }] : [];
  });
}

export type CatalogRow =
  | { kind: 'section'; key: string; categoryId: string; category: CatalogCategory }
  | { kind: 'products'; key: string; categoryId: string; items: (PublicProduct | null)[] }
  | { kind: 'empty'; key: string; query: string };

/**
 * Filas de la lista continua: por cada sección su título y sus filas de productos
 * (con la última fila rellenada con null). Sin coincidencias y con búsqueda activa,
 * una fila de vacío con el texto recortado.
 */
export function catalogRows(
  sections: readonly CatalogSection[],
  columns: number,
  query: string,
): CatalogRow[] {
  const rows: CatalogRow[] = [];
  for (const section of sections) {
    const id = section.category.category_id;
    rows.push({ kind: 'section', key: `section:${id}`, categoryId: id, category: section.category });
    chunkRows(section.products, columns).forEach((items, index) => {
      rows.push({ kind: 'products', key: `products:${id}:${index}`, categoryId: id, items });
    });
  }
  if (rows.length === 0) {
    const trimmed = query.trim();
    if (trimmed.length > 0) rows.push({ kind: 'empty', key: 'empty', query: trimmed });
  }
  return rows;
}

/** Posición horizontal para centrar la categoría activa en la barra de categorías. */
export function navScrollX(itemX: number, itemWidth: number, viewportWidth: number): number {
  if (viewportWidth <= 0) return 0;
  if (itemWidth >= viewportWidth) return Math.max(0, itemX);
  return Math.max(0, itemX + itemWidth / 2 - viewportWidth / 2);
}

/** Última sección cuyo título ya pasó la línea de lectura (y = scroll + alto de la barra fija). */
export function activeCategoryAt(
  offsets: ReadonlyMap<string, number>,
  orderedIds: readonly string[],
  y: number,
): string | null {
  let active: string | null = null;
  for (const id of orderedIds) {
    const offset = offsets.get(id);
    if (offset === undefined) continue;
    if (offset <= y + 1) active = id;
    else break;
  }
  return active;
}
