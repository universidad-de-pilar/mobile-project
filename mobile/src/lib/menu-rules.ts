import { ApiError } from '@/lib/api';
import type { Product } from '@/lib/admin-api';

/** Tope de productos por menú; el backend responde 400 si se pasa (la UI avisa antes). */
export const MAX_MENU_ITEMS = 200;

export function validateMenuName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Ingresá el nombre.';
  return trimmed.length > 80 ? 'El nombre admite hasta 80 caracteres.' : null;
}

export function menuItemLimitMessage(count: number): string | null {
  return count >= MAX_MENU_ITEMS ? `Un menú admite hasta ${MAX_MENU_ITEMS} productos.` : null;
}

/** Producto del catálogo del tenant con la marca de pertenencia al menú del local activo (F4-N5). */
export type CatalogProduct = Product & { in_menu: boolean };

/**
 * Cruce catálogo/menú del owner: todos los productos del tenant, marcados los que ofrece
 * el local activo. El producto del menú trae `sold_out`; el del tenant no.
 */
export function buildAdminCatalog(
  tenantProducts: readonly Product[],
  menuProducts: readonly Product[],
): CatalogProduct[] {
  const inMenu = new Map(menuProducts.map((product) => [product.product_id, product]));
  return tenantProducts.map((product) => {
    const offered = inMenu.get(product.product_id);
    return offered
      ? { ...product, sold_out: offered.sold_out === true, in_menu: true }
      : { ...product, in_menu: false };
  });
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Productos del tenant que todavía no están en el menú y coinciden con la búsqueda. */
export function filterMenuCandidates(
  products: readonly Product[],
  selectedIds: readonly string[],
  query: string,
): Product[] {
  const selected = new Set(selectedIds);
  const q = fold(query.trim());
  return products.filter(
    (product) =>
      !selected.has(product.product_id) &&
      (!q || fold(product.name).includes(q) || fold(product.sku ?? '').includes(q)),
  );
}

/**
 * Locales elegidos que hoy pertenecen a otro menú: al guardar, el backend los reasigna
 * a este menú y el otro se los queda sin catálogo en ese local.
 */
export function storesReassigned(
  selectedIds: readonly string[],
  menuByStore: ReadonlyMap<string, string>,
  currentMenuId: string,
): string[] {
  return selectedIds.filter((storeId) => {
    const menuId = menuByStore.get(storeId);
    return Boolean(menuId) && menuId !== currentMenuId;
  });
}

/** Locales que estaban asignados y ya no se seleccionan: al guardar quedan sin catálogo. */
export function storesRemoved(selectedIds: readonly string[], assignedIds: readonly string[]): string[] {
  const selected = new Set(selectedIds);
  return assignedIds.filter((storeId) => !selected.has(storeId));
}

export function menuErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'MENU_NOT_FOUND') return 'El menú ya no existe.';
    if (error.code === 'PRODUCT_NOT_FOUND') return 'Uno de los productos ya no existe.';
    if (error.code === 'STORE_NOT_FOUND') return 'Uno de los locales ya no existe.';
    if (error.code === 'STORE_HAS_MENU') return 'Otro menú se quedó con ese local. Volvé a intentar.';
    if (error.status === 400) return 'Revisá el nombre y la lista de productos.';
    if (error.status === 403) return 'No tenés permiso para esta acción.';
    if (error.status === 0) return 'No se pudo conectar con el servidor.';
  }
  return 'No se pudo guardar el menú.';
}
