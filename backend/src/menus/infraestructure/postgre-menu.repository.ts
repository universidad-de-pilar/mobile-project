import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { IMenuRepository, ReplaceMenuItemsGroup, ReplaceMenuStoresResult } from "../domain/menu.repository";
import { StoreHasMenuError } from "../domain/menu.errors";
import { Menu, MenuCategory, MenuItem, MenuStore } from "../domain/menu";

const UNIQUE_VIOLATION = '23505';
const pgCode = (error: any): string | undefined => error?.driverError?.code ?? error?.code;

// Conteos en subconsultas: un menu se lista con store_count/item_count sin joins que dupliquen filas.
const MENU_SELECT = `SELECT m.menu_id, m.name, m.created_at, m.updated_at,
        (SELECT count(*)::int FROM menu_stores ms WHERE ms.menu_id = m.menu_id) AS store_count,
        (SELECT count(*)::int FROM menu_items mi WHERE mi.menu_id = m.menu_id) AS item_count
     FROM menus m`;

@Injectable()
export class PostgreMenuRepository implements IMenuRepository {

    constructor(@InjectDataSource() private readonly dataSource: DataSource){}

    list(tenantId: string): Promise<Menu[]> {
        return this.dataSource.query(`${MENU_SELECT} WHERE m.tenant_id = $1 ORDER BY lower(m.name), m.menu_id`, [tenantId]);
    }

    async findOne(tenantId: string, menuId: string): Promise<Menu | null> {
        const rows = await this.dataSource.query(`${MENU_SELECT} WHERE m.tenant_id = $1 AND m.menu_id = $2`, [tenantId, menuId]);
        return rows[0] ?? null;
    }

    async create(tenantId: string, name: string): Promise<Menu> {
        const rows = await this.dataSource.query(
            `INSERT INTO menus (tenant_id, name) VALUES ($1, $2)
             RETURNING menu_id, name, 0 AS store_count, 0 AS item_count, created_at, updated_at`,
            [tenantId, name],
        );
        return rows[0];
    }

    async rename(tenantId: string, menuId: string, name: string): Promise<Menu | null> {
        // pg returns [rows, affectedCount] for UPDATE
        const [rows] = await this.dataSource.query(
            `UPDATE menus SET name = $3, updated_at = now() WHERE tenant_id = $1 AND menu_id = $2 RETURNING menu_id`,
            [tenantId, menuId, name],
        );
        return rows[0] ? this.findOne(tenantId, menuId) : null;
    }

    async delete(tenantId: string, menuId: string): Promise<boolean> {
        const [, affected] = await this.dataSource.query(
            `DELETE FROM menus WHERE tenant_id = $1 AND menu_id = $2`,
            [tenantId, menuId],
        );
        return affected > 0;
    }

    listItems(tenantId: string, menuId: string): Promise<MenuItem[]> {
        return this.dataSource.query(
            `SELECT mi.product_id, p.name, mi.sort_order
             FROM menu_items mi
             JOIN products p ON p.product_id = mi.product_id AND p.tenant_id = mi.tenant_id
             WHERE mi.menu_id = $1 AND mi.tenant_id = $2
             ORDER BY mi.sort_order, p.name, mi.product_id`,
            [menuId, tenantId],
        );
    }

    listStores(tenantId: string, menuId: string): Promise<MenuStore[]> {
        return this.dataSource.query(
            `SELECT ms.store_id, s.name, s.slug
             FROM menu_stores ms
             JOIN stores s ON s.store_id = ms.store_id AND s.tenant_id = ms.tenant_id
             WHERE ms.menu_id = $1 AND ms.tenant_id = $2
             ORDER BY s.name, ms.store_id`,
            [menuId, tenantId],
        );
    }

    // Derivadas de los productos presentes (F4.1-D-1), con el orden y el nombre efectivos del menu.
    listMenuCategories(tenantId: string, menuId: string): Promise<MenuCategory[]> {
        return this.dataSource.query(
            `SELECT c.category_id, c.name, mc.display_name,
                    COALESCE(mc.sort_order, c.sort_order) AS sort_order
             FROM menu_items mi
             JOIN products p ON p.product_id = mi.product_id AND p.tenant_id = mi.tenant_id
             JOIN categories c ON c.category_id = p.category_id AND c.tenant_id = p.tenant_id
             LEFT JOIN menu_categories mc ON mc.menu_id = mi.menu_id AND mc.category_id = c.category_id AND mc.tenant_id = mi.tenant_id
             WHERE mi.menu_id = $1 AND mi.tenant_id = $2
             GROUP BY c.category_id, c.name, mc.display_name, mc.sort_order
             ORDER BY COALESCE(mc.sort_order, c.sort_order), c.name, c.category_id`,
            [menuId, tenantId],
        );
    }

    // El category_id hace falta para validar que cada producto pertenece a su grupo.
    async findProductsByIds(tenantId: string, productIds: string[]): Promise<{ product_id: string; category_id: string }[]> {
        if (productIds.length === 0) {
            return [];
        }
        return this.dataSource.query(
            'SELECT product_id, category_id FROM products WHERE tenant_id = $1 AND product_id = ANY($2::uuid[])',
            [tenantId, productIds],
        );
    }

    // Existencias y nombre del tenant en una sola consulta; el nombre valida el nombre efectivo repetido.
    async findOwnedCategories(tenantId: string, categoryIds: string[]): Promise<{ category_id: string; name: string }[]> {
        if (categoryIds.length === 0) {
            return [];
        }
        return this.dataSource.query(
            'SELECT category_id, name FROM categories WHERE tenant_id = $1 AND category_id = ANY($2::uuid[])',
            [tenantId, categoryIds],
        );
    }

    async findOwnedStoreIds(tenantId: string, storeIds: string[]): Promise<string[]> {
        if (storeIds.length === 0) {
            return [];
        }
        const rows = await this.dataSource.query(
            'SELECT store_id FROM stores WHERE tenant_id = $1 AND store_id = ANY($2::uuid[])',
            [tenantId, storeIds],
        );
        return rows.map((row: { store_id: string }) => row.store_id);
    }

    // Reemplazo atomico de items y categorias bajo el lock del menu: la invariante se cumple por construccion.
    // El sort_order de items es la posicion plana y el de categorias la posicion del grupo.
    async replaceItems(tenantId: string, menuId: string, groups: ReplaceMenuItemsGroup[]): Promise<boolean> {
        const productIds = groups.flatMap((group) => group.product_ids);
        const categoryIds = groups.map((group) => group.category_id);
        const displayNames = groups.map((group) => group.display_name);
        return this.dataSource.transaction(async (manager) => {
            const locked = await manager.query(
                'SELECT menu_id FROM menus WHERE menu_id = $1 AND tenant_id = $2 FOR UPDATE',
                [menuId, tenantId],
            );
            if (locked.length === 0) {
                return false;
            }
            await manager.query('DELETE FROM menu_items WHERE menu_id = $1 AND tenant_id = $2', [menuId, tenantId]);
            await manager.query('DELETE FROM menu_categories WHERE menu_id = $1 AND tenant_id = $2', [menuId, tenantId]);
            if (productIds.length > 0) {
                await manager.query(
                    `INSERT INTO menu_items (menu_id, product_id, tenant_id, sort_order)
                     SELECT $1, v.product_id, $2, (v.position - 1)::int
                     FROM unnest($3::uuid[]) WITH ORDINALITY AS v(product_id, position)`,
                    [menuId, tenantId, productIds],
                );
                await manager.query(
                    `INSERT INTO menu_categories (menu_id, category_id, tenant_id, sort_order, display_name)
                     SELECT $1, g.category_id, $2, (g.position - 1)::int, g.display_name
                     FROM unnest($3::uuid[], $4::text[]) WITH ORDINALITY AS g(category_id, display_name, position)`,
                    [menuId, tenantId, categoryIds, displayNames],
                );
            }
            await manager.query('UPDATE menus SET updated_at = now() WHERE menu_id = $1 AND tenant_id = $2', [menuId, tenantId]);
            return true;
        });
    }

    // Reemplazo completo de los locales: se liberan los locales nuevos de otros menus antes de insertar.
    // uq_menu_stores_store es la garantia final ante una carrera entre dos menus.
    async replaceStores(tenantId: string, menuId: string, storeIds: string[]): Promise<ReplaceMenuStoresResult> {
        try {
            const status = await this.dataSource.transaction(async (manager) => {
                const locked = await manager.query(
                    'SELECT menu_id FROM menus WHERE menu_id = $1 AND tenant_id = $2 FOR UPDATE',
                    [menuId, tenantId],
                );
                if (locked.length === 0) {
                    return 'menu_not_found' as const;
                }
                await manager.query('DELETE FROM menu_stores WHERE menu_id = $1 AND tenant_id = $2', [menuId, tenantId]);
                if (storeIds.length > 0) {
                    await manager.query(
                        'DELETE FROM menu_stores WHERE tenant_id = $1 AND store_id = ANY($2::uuid[])',
                        [tenantId, storeIds],
                    );
                    await manager.query(
                        `INSERT INTO menu_stores (menu_id, store_id, tenant_id)
                         SELECT $1, unnest($2::uuid[]), $3`,
                        [menuId, storeIds, tenantId],
                    );
                }
                await manager.query('UPDATE menus SET updated_at = now() WHERE menu_id = $1 AND tenant_id = $2', [menuId, tenantId]);
                return 'ok' as const;
            });
            return { status };
        } catch (error) {
            if (pgCode(error) === UNIQUE_VIOLATION) {
                throw new StoreHasMenuError();
            }
            throw error;
        }
    }
}
