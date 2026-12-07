// Tope de productos por menu (la API reemplaza la lista completa bajo lock).
export const MAX_MENU_ITEMS = 200;

export interface Menu {
    menu_id: string;
    name: string;
    store_count: number;
    item_count: number;
    created_at: Date;
    updated_at: Date;
}

export interface MenuItem {
    product_id: string;
    name: string;
    sort_order: number;
}

export interface MenuStore {
    store_id: string;
    name: string;
    slug: string;
}

export interface MenuDetail extends Menu {
    items: MenuItem[];
    stores: MenuStore[];
}
