import { ApiError } from '@/lib/api';
import type { Category, MenuCategory, MenuCategoryInput, MenuItem, Product } from '@/lib/admin-api';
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

/** Categoría mínima para agrupar candidatos; `Category` del backoffice la cumple. */
export type CategoryRef = Pick<Category, 'category_id' | 'name' | 'sort_order'>;

/** Categoría del menú con su nombre del tenant, override y orden propios. */
export type MenuCategoryRef = Pick<MenuCategory, 'category_id' | 'name' | 'display_name' | 'sort_order'>;

/** Productos del menú de una categoría, en el orden en que se guardan dentro de ella. */
export type MenuGroup = {
  /** null = producto con categoría desconocida (se agrupa al final en "Sin categoría"). */
  category_id: string | null;
  /** Nombre del comercio; vuelve a usarse cuando no hay nombre propio. */
  tenant_name: string;
  /** Nombre efectivo para mostrar (el propio del menú o el del comercio). */
  name: string;
  /** Nombre propio del menú (texto tal cual se escribe); vacío o null = usar el del comercio. */
  display_name: string | null;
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
function orderCategories<T extends { category_id: string; sort_order: number }>(categories: readonly T[]) {
  const known = [...categories].sort((a, b) => a.sort_order - b.sort_order);
  return { known, ids: new Set(known.map((category) => category.category_id)) };
}

/** El grupo huérfano no se confunde con una categoría real que se llame igual. */
function orphanName(names: readonly string[]): string {
  const taken = names.some((name) => name.trim().toLowerCase() === SIN_CATEGORIA.toLowerCase());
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
  if (orphan.length > 0) groups.push({ category_id: null, name: orphanName(known.map((category) => category.name)), items: orphan });
  return groups;
}

/** Un grupo arranca abierto solo si el total a listar entra en el umbral de plegado. */
export function groupsStartExpanded(total: number): boolean {
  return total <= MENU_COLLAPSE_AT;
}

/** Nombre efectivo de una categoría del menú: el propio si tiene, si no el del comercio. */
export function effectiveCategoryName(category: Pick<MenuCategoryRef, 'name' | 'display_name'>): string {
  const own = category.display_name?.trim();
  return own ? own : category.name;
}

/** Nombre propio listo para guardar: trim y vacío = null (usa el del comercio). */
function normalizeDisplayName(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Categorías del menú en su orden más las del comercio que todavía no tienen productos en
 * él, al final. Así la primera alta de una categoría la deja última (F4.1-D-6) y el
 * agrupado puede resolver su nombre del tenant.
 */
export function menuCategoryRefs(
  menuCategories: readonly MenuCategoryRef[],
  tenantCategories: readonly CategoryRef[],
): MenuCategoryRef[] {
  const known = new Set(menuCategories.map((category) => category.category_id));
  const lastOrder = menuCategories.reduce((top, category) => Math.max(top, category.sort_order), -1);
  const appended = tenantCategories
    .filter((category) => !known.has(category.category_id))
    .map((category, index) => ({
      category_id: category.category_id,
      name: category.name,
      display_name: null,
      sort_order: lastOrder + 1 + index,
    }));
  return [...menuCategories, ...appended];
}

/** Agrupa los productos del menú por el orden del menú (no el del tenant) y con nombre efectivo. */
export function groupMenuItems(
  items: readonly MenuItem[],
  menuCategories: readonly MenuCategoryRef[],
  products: readonly Pick<Product, 'product_id' | 'category_id'>[],
): MenuGroup[] {
  const categoryOf = new Map(products.map((product) => [product.product_id, product.category_id]));
  const { known, ids } = orderCategories(menuCategories);
  const buckets = new Map<string, MenuItem[]>();
  const orphan: MenuItem[] = [];
  for (const item of items) {
    const categoryId = categoryOf.get(item.product_id) ?? '';
    if (!ids.has(categoryId)) {
      orphan.push(item);
      continue;
    }
    const bucket = buckets.get(categoryId);
    if (bucket) bucket.push(item);
    else buckets.set(categoryId, [item]);
  }
  const groups: MenuGroup[] = [];
  for (const category of known) {
    const bucket = buckets.get(category.category_id);
    if (!bucket) continue;
    groups.push({
      category_id: category.category_id,
      tenant_name: category.name,
      name: effectiveCategoryName(category),
      display_name: normalizeDisplayName(category.display_name),
      items: bucket,
    });
  }
  if (orphan.length > 0) {
    groups.push({
      category_id: null,
      tenant_name: SIN_CATEGORIA,
      name: orphanName(groups.map((group) => group.name)),
      display_name: null,
      items: orphan,
    });
  }
  return groups;
}

/**
 * Cuerpo del PUT: categorías en el orden del menú y, dentro, productos en orden.
 * Los productos sin categoría válida no se envían: el menú los quita al guardar.
 */
export function toMenuItemsPayload(groups: readonly MenuGroup[]): MenuCategoryInput[] {
  return groups
    .filter((group): group is MenuGroup & { category_id: string } => group.category_id !== null && group.items.length > 0)
    .map((group) => ({
      category_id: group.category_id,
      display_name: normalizeDisplayName(group.display_name),
      product_ids: group.items.map((item) => item.product_id),
    }));
}

/**
 * Hay cambios sin guardar en categorías y productos: compara lo que se enviaría al guardar.
 * Lo que el payload no incluye (productos sin categoría) no cuenta como cambio.
 */
export function menuItemsDirty(current: readonly MenuGroup[], saved: readonly MenuGroup[]): boolean {
  return JSON.stringify(toMenuItemsPayload(current)) !== JSON.stringify(toMenuItemsPayload(saved));
}

/** Clave estable de un grupo: la categoría desconocida usa un id propio. */
export const menuGroupKey = (categoryId: string | null) => categoryId ?? 'sin-categoria';

/** Categoría elegida en el maestro-detalle: la pedida si sigue en el menú, si no la primera. */
export function resolveSelectedGroup(groups: readonly MenuGroup[], selectedKey: string | null): string | null {
  if (selectedKey !== null && groups.some((group) => menuGroupKey(group.category_id) === selectedKey)) return selectedKey;
  return groups.length > 0 ? menuGroupKey(groups[0].category_id) : null;
}

/** Selección al quitar una categoría (se calcula antes de quitarla): la siguiente, si no la anterior. */
export function selectionAfterRemoval(groups: readonly MenuGroup[], removedKey: string): string | null {
  const index = groups.findIndex((group) => menuGroupKey(group.category_id) === removedKey);
  if (index < 0) return null;
  const neighbor = groups[index + 1] ?? groups[index - 1];
  return neighbor ? menuGroupKey(neighbor.category_id) : null;
}

/** Productos que no se pueden guardar por no tener categoría resoluble: el menú los quita al guardar. */
export function menuOrphanItems(groups: readonly MenuGroup[]): MenuItem[] {
  return groups.filter((group) => group.category_id === null).flatMap((group) => group.items);
}

/** Quitar este producto deja la categoría sin productos del menú (pierde nombre propio y posición). */
export function removesCategoryWithLastItem(
  groups: readonly MenuGroup[],
  categoryId: string | null,
  productId: string,
): boolean {
  if (categoryId === null) return false;
  const group = groups.find((candidate) => candidate.category_id === categoryId);
  if (!group) return false;
  return group.items.length === 1 && group.items[0].product_id === productId;
}

/** Mueve una categoría completa arriba/abajo; los extremos y "Sin categoría" no se mueven. */
export function moveMenuCategory(
  groups: readonly MenuGroup[],
  categoryId: string | null,
  direction: -1 | 1,
): MenuGroup[] {
  const next = [...groups];
  if (categoryId === null) return next;
  const index = next.findIndex((group) => group.category_id === categoryId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= next.length) return next;
  // "Sin categoría" queda siempre al final: no se intercambia con ella.
  if (next[target].category_id === null) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Quita una categoría del menú con todos sus productos. */
export function removeMenuCategory(groups: readonly MenuGroup[], categoryId: string | null): MenuGroup[] {
  if (categoryId === null) return [...groups];
  return groups.filter((group) => group.category_id !== categoryId);
}

/** Setea el nombre propio del menú; el vacío vuelve al nombre del comercio. */
export function setCategoryDisplayName(
  groups: readonly MenuGroup[],
  categoryId: string | null,
  displayName: string | null,
): MenuGroup[] {
  if (categoryId === null) return [...groups];
  return groups.map((group) => {
    if (group.category_id !== categoryId) return group;
    const own = displayName?.trim();
    return { ...group, display_name: displayName, name: own ? own : group.tenant_name };
  });
}

/** Valida el nombre propio: vacío = usar el del comercio; tope 80 como la base. */
export function validateMenuCategoryName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  return trimmed.length > 80 ? 'El nombre de la categoría admite hasta 80 caracteres.' : null;
}

/**
 * Nombres efectivos repetidos dentro del menú (sin distinguir mayúsculas). Bloquea el
 * guardado antes del 409 del backend; los productos sin categoría no se envían.
 */
export function duplicateCategoryNameMessage(groups: readonly MenuGroup[]): string | null {
  const seen = new Set<string>();
  for (const group of groups) {
    if (group.category_id === null) continue;
    const key = group.name.trim().toLowerCase();
    if (seen.has(key)) {
      return `Hay dos categorías con el mismo nombre en este menú: "${group.name.trim()}". Cambiá uno o volvé al nombre del comercio.`;
    }
    seen.add(key);
  }
  return null;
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

export type AddMenuGroupsResult = { groups: MenuGroup[]; added: number; error: string | null };

/**
 * Suma los productos elegidos al final de su categoría del menú; si la categoría todavía
 * no está, entra al final (antes de "Sin categoría") con el nombre del comercio. No
 * agrega nada si la selección pasa el tope.
 */
export function addProductsToGroups(
  groups: readonly MenuGroup[],
  products: readonly Product[],
  tenantCategories: readonly CategoryRef[],
  max: number = MAX_MENU_ITEMS,
): AddMenuGroupsResult {
  const current = new Set(groups.flatMap((group) => group.items.map((item) => item.product_id)));
  const fresh = products.filter((product) => !current.has(product.product_id));
  const total = groups.reduce((count, group) => count + group.items.length, 0);
  const available = Math.max(0, max - total);
  if (fresh.length > available) {
    return { groups: [...groups], added: 0, error: menuSelectionLimitMessage(available) };
  }
  if (fresh.length === 0) return { groups: [...groups], added: 0, error: null };

  const tenantById = new Map(tenantCategories.map((category) => [category.category_id, category]));
  const next = groups.map((group) => ({ ...group, items: [...group.items] }));
  // "Sin categoría" siempre queda al final: las categorías nuevas entran antes.
  const insertGroup = (group: MenuGroup) => {
    const orphanIndex = next.findIndex((candidate) => candidate.category_id === null);
    if (orphanIndex < 0) next.push(group);
    else next.splice(orphanIndex, 0, group);
  };
  for (const product of fresh) {
    const category = tenantById.get(product.category_id);
    const target = category
      ? next.find((group) => group.category_id === category.category_id)
      : next.find((group) => group.category_id === null);
    if (target) {
      target.items.push({ product_id: product.product_id, name: product.name, sort_order: 0 });
      continue;
    }
    const item = { product_id: product.product_id, name: product.name, sort_order: 0 };
    if (category) {
      insertGroup({
        category_id: category.category_id,
        tenant_name: category.name,
        name: category.name,
        display_name: null,
        items: [item],
      });
    } else {
      next.push({
        category_id: null,
        tenant_name: SIN_CATEGORIA,
        name: orphanName(next.map((group) => group.name)),
        display_name: null,
        items: [item],
      });
    }
  }
  return { groups: next, added: fresh.length, error: null };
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
    if (error.code === 'CATEGORY_NOT_FOUND') return 'Una de las categorías ya no existe.';
    if (error.code === 'STORE_NOT_FOUND') return 'Uno de los locales ya no existe.';
    if (error.code === 'MENU_CATEGORY_NAME_TAKEN') return 'Ese nombre de categoría ya se usa en el menú. Elegí otro.';
    if (error.code === 'STORE_HAS_MENU') return 'Otro menú se quedó con ese local. Volvé a intentar.';
    if (error.status === 400) return 'Revisá el nombre de las categorías y la lista de productos.';
    if (error.status === 403) return 'No tenés permiso para esta acción.';
    if (error.status === 0) return 'No se pudo conectar con el servidor.';
  }
  return 'No se pudo guardar el menú.';
}
