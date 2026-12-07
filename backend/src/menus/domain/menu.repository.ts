import { Menu, MenuItem, MenuStore } from "./menu";

export const MENU_REPOSITORY = Symbol('MENU_REPOSITORY')

export interface ReplaceMenuStoresResult {
    status: 'ok' | 'menu_not_found';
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
    // Subconjunto de ids que existen en el tenant; sirve para validar en lote (sin N+1).
    findOwnedProductIds(tenantId: string, productIds: string[]): Promise<string[]>;
    findOwnedStoreIds(tenantId: string, storeIds: string[]): Promise<string[]>;
    // false = menu inexistente o de otro tenant.
    replaceItems(tenantId: string, menuId: string, productIds: string[]): Promise<boolean>;
    replaceStores(tenantId: string, menuId: string, storeIds: string[]): Promise<ReplaceMenuStoresResult>;
}
