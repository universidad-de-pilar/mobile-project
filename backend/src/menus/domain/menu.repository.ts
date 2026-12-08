import { Menu, MenuCategory, MenuItem, MenuStore } from "./menu";

export const MENU_REPOSITORY = Symbol('MENU_REPOSITORY')

export interface ReplaceMenuStoresResult {
    status: 'ok' | 'menu_not_found';
}

// Grupo del cuerpo nuevo de PUT /menus/:id/items; el orden del arreglo es el sort_order del menu.
export interface ReplaceMenuItemsGroup {
    category_id: string;
    display_name: string | null;
    product_ids: string[];
}

// replaceItems/replaceStores arrancan su transaccion con SELECT ... FOR UPDATE de la fila del menu.
export interface IMenuRepository{
    list(tenantId: string): Promise<Menu[]>;
    findOne(tenantId: string, menuId: string): Promise<Menu | null>;
    create(tenantId: string, name: string): Promise<Menu>;
    rename(tenantId: string, menuId: string, name: string): Promise<Menu | null>;
    delete(tenantId: string, menuId: string): Promise<boolean>;
    listItems(tenantId: string, menuId: string): Promise<MenuItem[]>;
    listStores(tenantId: string, menuId: string): Promise<MenuStore[]>;
    // Categorias derivadas de los productos presentes, con el orden y el nombre del menu.
    listMenuCategories(tenantId: string, menuId: string): Promise<MenuCategory[]>;
    // Lecturas por lote para validar el reemplazo (sin N+1).
    findProductsByIds(tenantId: string, productIds: string[]): Promise<{ product_id: string; category_id: string }[]>;
    findOwnedCategories(tenantId: string, categoryIds: string[]): Promise<{ category_id: string; name: string }[]>;
    findOwnedStoreIds(tenantId: string, storeIds: string[]): Promise<string[]>;
    // false = menu inexistente o de otro tenant.
    replaceItems(tenantId: string, menuId: string, groups: ReplaceMenuItemsGroup[]): Promise<boolean>;
    replaceStores(tenantId: string, menuId: string, storeIds: string[]): Promise<ReplaceMenuStoresResult>;
}
