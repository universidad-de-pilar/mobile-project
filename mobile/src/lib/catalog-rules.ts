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
