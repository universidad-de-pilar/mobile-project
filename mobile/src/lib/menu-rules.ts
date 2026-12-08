import { ApiError } from '@/lib/api';
import type { Category, MenuItem, Product } from '@/lib/admin-api';
import { moveItem } from '@/lib/content-rules';

/** Tope de productos por menú; el backend responde 400 si se pasa (la UI avisa antes). */
export const MAX_MENU_ITEMS = 200;

/**
 * Con menús de hasta 30 productos las categorías arrancan abiertas; arriba arrancan
 * plegadas para que el editor siga siendo legible con decenas de productos.
 */
export const MENU_COLLAPSE_AT = 30;

/** Grupo de menú sin categoría resoluble: producto cuyo category_id no está en el listado. */
export const SIN_CATEGORIA = 'Sin categoría';

/** Categoría mínima para agrupar; `Category` del backoffice la cumple. */
export type CategoryRef = Pick<Category, 'category_id' | 'name' | 'sort_order'>;

/** Productos del menú de una categoría, en el orden en que se guardan dentro de ella. */
export type MenuGroup = {
  /** null = producto con categoría desconocida (se agrupa al final en "Sin categoría"). */
  category_id: string | null;
  name: string;
  items: MenuItem[];
};

/** Candidatos a agregar, agrupados igual que los productos del menú. */
export type CandidateGroup = {
  category_id: string | null;
  name: string;
  products: Product[];
};

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/**
 * La API ya entrega las categorías ordenadas (sort_order y nombre con la collation de
 * Postgres). Solo se estabiliza por sort_order: reordenar por nombre en el cliente
 * puede diferir del catálogo público con mayúsculas y tildes.
 */
function orderCategories(categories: readonly CategoryRef[]) {
  const known = [...categories].sort((a, b) => a.sort_order - b.sort_order);
  return { known, ids: new Set(known.map((category) => category.category_id)) };
}

/** El grupo huérfano no se confunde con una categoría real que se llame igual. */
function orphanName(known: readonly CategoryRef[]): string {
  const taken = known.some((category) => category.name.trim().toLowerCase() === SIN_CATEGORIA.toLowerCase());
  return taken ? `${SIN_CATEGORIA} (no encontrada)` : SIN_CATEGORIA;
}

type OrderedGroup<T> = { category_id: string | null; name: string; items: T[] };

/** Agrupa en el orden recibido de categorías y deja los huérfanos al final. */
function groupByCategory<T>(
  items: readonly T[],
  categories: readonly CategoryRef[],
  categoryOf: (item: T) => string,
): OrderedGroup<T>[] {
  const { known, ids } = orderCategories(categories);
  const buckets = new Map<string, T[]>();
  const orphan: T[] = [];
  for (const item of items) {
    const categoryId = categoryOf(item);
    if (!ids.has(categoryId)) {
      orphan.push(item);
      continue;
    }
    const bucket = buckets.get(categoryId);
    if (bucket) bucket.push(item);
    else buckets.set(categoryId, [item]);
  }
  const groups: OrderedGroup<T>[] = [];
  for (const category of known) {
    const bucket = buckets.get(category.category_id);
    if (bucket) groups.push({ category_id: category.category_id, name: category.name, items: bucket });
  }
  if (orphan.length > 0) groups.push({ category_id: null, name: orphanName(known), items: orphan });
  return groups;
}

/** Un grupo arranca abierto solo si el total a listar entra en el umbral de plegado. */
export function groupsStartExpanded(total: number): boolean {
  return total <= MENU_COLLAPSE_AT;
}

/** Agrupa los productos del menú por categoría, en el orden del catálogo público. */
export function groupMenuItems(
  items: readonly MenuItem[],
  categories: readonly CategoryRef[],
  products: readonly Pick<Product, 'product_id' | 'category_id'>[],
): MenuGroup[] {
  const categoryOf = new Map(products.map((product) => [product.product_id, product.category_id]));
  return groupByCategory(items, categories, (item) => categoryOf.get(item.product_id) ?? '');
}

/** Junta los grupos en la lista que se envía a `saveMenuItems`: categoría y luego orden interno. */
export function flattenMenuGroups(groups: readonly MenuGroup[]): MenuItem[] {
  let position = 0;
  return groups.flatMap((group) => group.items.map((item) => ({ ...item, sort_order: position++ })));
}

/** Mueve un producto una posición dentro de su categoría; los extremos no hacen nada. */
export function moveMenuItem(
  groups: readonly MenuGroup[],
  categoryId: string | null,
  index: number,
  direction: -1 | 1,
): MenuGroup[] {
  return groups.map((group) =>
    group.category_id === categoryId ? { ...group, items: moveItem(group.items, index, direction) } : group,
  );
}

/** Quita un producto de su categoría y descarta el grupo si quedó vacío. */
export function removeMenuItem(
  groups: readonly MenuGroup[],
  categoryId: string | null,
  productId: string,
): MenuGroup[] {
  return groups
    .map((group) =>
      group.category_id === categoryId
        ? { ...group, items: group.items.filter((item) => item.product_id !== productId) }
        : group,
    )
    .filter((group) => group.items.length > 0);
}

/** Aviso de tope al agregar en lote: indica cuántos productos más entran. */
export function menuSelectionLimitMessage(available: number): string {
  if (available <= 0) {
    return `Un menú admite hasta ${MAX_MENU_ITEMS} productos. Quitá algunos antes de agregar otros.`;
  }
  return `La selección supera el tope: podés agregar ${available} ${plural(available, 'producto', 'productos')} más.`;
}

export type AddMenuItemsResult = { items: MenuItem[]; added: number; error: string | null };

/**
 * Suma los productos elegidos al final de su categoría y devuelve la lista ya ordenada
 * para guardar. Si la selección pasa el tope no agrega nada y explica cuántos entran.
 */
export function addProductsToMenu(
  items: readonly MenuItem[],
  products: readonly Product[],
  categories: readonly CategoryRef[],
  catalog: readonly Product[],
  max: number = MAX_MENU_ITEMS,
): AddMenuItemsResult {
  const current = new Set(items.map((item) => item.product_id));
  const fresh = products.filter((product) => !current.has(product.product_id));
  const available = Math.max(0, max - items.length);
  if (fresh.length > available) {
    return { items: [...items], added: 0, error: menuSelectionLimitMessage(available) };
  }
  if (fresh.length === 0) return { items: [...items], added: 0, error: null };
  const appended = [
    ...items,
    ...fresh.map((product) => ({ product_id: product.product_id, name: product.name, sort_order: 0 })),
  ];
  return { items: flattenMenuGroups(groupMenuItems(appended, categories, catalog)), added: fresh.length, error: null };
}

/** Agrupa los candidatos por categoría; los grupos sin productos no se devuelven. */
export function groupMenuCandidates(
  products: readonly Product[],
  categories: readonly CategoryRef[],
): CandidateGroup[] {
  return groupByCategory(products, categories, (product) => product.category_id).map((group) => ({
    category_id: group.category_id,
    name: group.name,
    products: group.items,
  }));
}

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
