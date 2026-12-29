import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource, EntityManager } from "typeorm";
import type { SqlExecutor } from "src/db/unit-of-work";
import { OrderStatus } from "../domain/order-status";
import {
    IOrderRepository, IOrderTransaction, NewOrder, NewOrderItem, OrderBoardRow, OrderCategorySlot, OrderChildProduct, OrderCombo, OrderDetail, OrderListFilter, OrderOption, OrderPriceSlot, OrderProduct, OrderProductOptionGroup, OrderProductPrice, OrderProductSlot, OrderSlotItemAssignment, OrderStore, OrderSummary, OrderTracking,
} from "../domain/order.repository";

class PostgreOrderTransaction implements IOrderTransaction {

    constructor(private readonly manager: EntityManager){}

    // Productos del menu del local (fuera del menu = no se devuelve) + agotado por local.
    findProducts(tenantId: string, storeId: string, productIds: string[]): Promise<OrderProduct[]> {
        return this.manager.query(
            `SELECT p.product_id, p.category_id, p.name, p.price,
                    (so.product_id IS NOT NULL) AS sold_out
             FROM menu_stores ms
             JOIN menu_items mi ON mi.menu_id = ms.menu_id AND mi.tenant_id = ms.tenant_id
             JOIN products p ON p.product_id = mi.product_id AND p.tenant_id = mi.tenant_id
             LEFT JOIN product_store_sold_out so ON so.product_id = p.product_id AND so.store_id = ms.store_id
             WHERE ms.tenant_id = $1 AND ms.store_id = $2 AND p.product_id = ANY($3::uuid[])`,
            [tenantId, storeId, productIds],
        );
    }

    // Una sola consulta por lote (sin N+1); TIME '24:00:00' queda como "24:00".
    async findProductSlots(tenantId: string, productIds: string[]): Promise<OrderProductSlot[]> {
        if (productIds.length === 0) return [];
        const rows = await this.manager.query(
            `SELECT product_id, days, start_time::text AS start, end_time::text AS end
             FROM product_availability_slots WHERE tenant_id = $1 AND product_id = ANY($2::uuid[])`,
            [tenantId, productIds],
        );
        return rows.map((row: OrderProductSlot) => ({ ...row, start: row.start.slice(0, 5), end: row.end.slice(0, 5) }));
    }

    async findCategorySlots(tenantId: string, categoryIds: string[]): Promise<OrderCategorySlot[]> {
        if (categoryIds.length === 0) return [];
        const rows = await this.manager.query(
            `SELECT category_id, days, start_time::text AS start, end_time::text AS end
             FROM category_availability_slots WHERE tenant_id = $1 AND category_id = ANY($2::uuid[])`,
            [tenantId, categoryIds],
        );
        return rows.map((row: OrderCategorySlot) => ({ ...row, start: row.start.slice(0, 5), end: row.end.slice(0, 5) }));
    }

    // Precios condicionados por lote; DATE queda como YYYY-MM-DD.
    async findProductPrices(tenantId: string, productIds: string[]): Promise<OrderProductPrice[]> {
        if (productIds.length === 0) return [];
        const rows = await this.manager.query(
            `SELECT product_id, price_id, amount, to_char(valid_from, 'YYYY-MM-DD') AS "from", to_char(valid_to, 'YYYY-MM-DD') AS "to"
             FROM product_prices WHERE tenant_id = $1 AND product_id = ANY($2::uuid[])`,
            [tenantId, productIds],
        );
        return rows.map((row: OrderProductPrice) => ({ ...row, from: row.from ?? null, to: row.to ?? null }));
    }

    async findProductPriceSlots(tenantId: string, priceIds: string[]): Promise<OrderPriceSlot[]> {
        if (priceIds.length === 0) return [];
        const rows = await this.manager.query(
            `SELECT price_id, days, start_time::text AS start, end_time::text AS end
             FROM product_price_slots WHERE tenant_id = $1 AND price_id = ANY($2::uuid[])`,
            [tenantId, priceIds],
        );
        return rows.map((row: OrderPriceSlot) => ({ ...row, start: row.start.slice(0, 5), end: row.end.slice(0, 5) }));
    }

    // Grupos asignados a los productos del pedido, en el orden del producto (sin N+1).
    findProductOptionGroups(tenantId: string, productIds: string[]): Promise<OrderProductOptionGroup[]> {
        if (productIds.length === 0) return Promise.resolve([]);
        return this.manager.query<OrderProductOptionGroup[]>(
            `SELECT pog.product_id, og.group_id, og.name AS group_name, og.kind, og.selection_type, og.min_select, og.max_select
             FROM product_option_groups pog
             JOIN option_groups og ON og.group_id = pog.group_id AND og.tenant_id = pog.tenant_id
             WHERE pog.tenant_id = $1 AND pog.product_id = ANY($2::uuid[])
             ORDER BY pog.product_id, pog.sort_order, pog.group_id`,
            [tenantId, productIds],
        );
    }

    // Opciones de los grupos asignados (activas e inactivas), en el orden canonico del contrato.
    findOptions(tenantId: string, groupIds: string[]): Promise<OrderOption[]> {
        if (groupIds.length === 0) return Promise.resolve([]);
        return this.manager.query<OrderOption[]>(
            `SELECT option_id, group_id, name, price_delta, is_active, max_quantity
             FROM options WHERE tenant_id = $1 AND group_id = ANY($2::uuid[])
             ORDER BY group_id, sort_order, option_id`,
            [tenantId, groupIds],
        );
    }

    // Estructura de los combos del pedido (LEFT JOIN para conservar un slot choice sin items), orden canonico.
    async findComboStructures(tenantId: string, productIds: string[]): Promise<OrderCombo[]> {
        if (productIds.length === 0) return [];
        const rows = await this.manager.query(
            `SELECT s.combo_id, s.slot_id, s.name AS slot_name, s.kind, s.min_select, s.max_select, s.sort_order AS slot_sort_order,
                    i.slot_item_id, i.product_id, i.quantity, i.price_delta, i.is_default, i.sort_order AS item_sort_order
             FROM combo_slots s
             LEFT JOIN combo_slot_items i ON i.slot_id = s.slot_id AND i.tenant_id = s.tenant_id
             WHERE s.tenant_id = $1 AND s.combo_id = ANY($2::uuid[])
             ORDER BY s.combo_id, s.sort_order, s.slot_id, i.sort_order, i.slot_item_id`,
            [tenantId, productIds],
        );
        const byCombo = new Map<string, OrderCombo>();
        for (const row of rows){
            let combo = byCombo.get(row.combo_id);
            if (!combo){
                combo = { combo_id: row.combo_id, slots: [] };
                byCombo.set(row.combo_id, combo);
            }
            let slot = combo.slots[combo.slots.length - 1];
            if (!slot || slot.slot_id !== row.slot_id){
                slot = {
                    slot_id: row.slot_id, name: row.slot_name, kind: row.kind, min_select: row.min_select,
                    max_select: row.max_select, sort_order: row.slot_sort_order, items: [],
                };
                combo.slots.push(slot);
            }
            if (row.slot_item_id !== null && row.product_id !== null){
                slot.items.push({
                    slot_item_id: row.slot_item_id, product_id: row.product_id, quantity: row.quantity,
                    price_delta: row.price_delta, is_default: row.is_default, sort_order: row.item_sort_order,
                });
            }
        }
        return [...byCombo.values()];
    }

    // Asignacion de slot items del tenant: distingue slot_item_not_found de slot_item_not_assigned.
    findComboSlotItems(tenantId: string, slotItemIds: string[]): Promise<OrderSlotItemAssignment[]> {
        if (slotItemIds.length === 0) return Promise.resolve([]);
        return this.manager.query<OrderSlotItemAssignment[]>(
            `SELECT i.slot_item_id, i.slot_id, s.combo_id
             FROM combo_slot_items i
             JOIN combo_slots s ON s.slot_id = i.slot_id AND s.tenant_id = i.tenant_id
             WHERE i.tenant_id = $1 AND i.slot_item_id = ANY($2::uuid[])`,
            [tenantId, slotItemIds],
        );
    }

    // Hijos por id con agotado del local, sin JOIN al menu (pueden no venderse sueltos, D1).
    findProductsByIds(tenantId: string, storeId: string, productIds: string[]): Promise<OrderChildProduct[]> {
        if (productIds.length === 0) return Promise.resolve([]);
        return this.manager.query<OrderChildProduct[]>(
            `SELECT p.product_id, p.name, p.category_id, p.product_type,
                    (so.product_id IS NOT NULL) AS sold_out
             FROM products p
             LEFT JOIN product_store_sold_out so
                    ON so.product_id = p.product_id AND so.store_id = $2 AND so.tenant_id = p.tenant_id
             WHERE p.tenant_id = $1 AND p.product_id = ANY($3::uuid[])`,
            [tenantId, storeId, productIds],
        );
    }

    async isActiveScreen(tenantId: string, storeId: string, screenId: string): Promise<boolean> {
        const rows = await this.manager.query(
            'SELECT 1 FROM screens WHERE screen_id = $1 AND tenant_id = $2 AND store_id = $3 AND is_active = true LIMIT 1',
            [screenId, tenantId, storeId],
        );
        return rows.length > 0;
    }

    // The row lock held until commit serializes concurrent orders of the same tenant.
    async nextOrderNumber(tenantId: string): Promise<number> {
        // pg returns [rows, affectedCount] for UPDATE
        const [rows] = await this.manager.query(
            'UPDATE tenants SET last_order_number = last_order_number + 1 WHERE tenant_id = $1 RETURNING last_order_number',
            [tenantId],
        );
        return rows[0].last_order_number;
    }

    async insertOrder(tenantId: string, order: NewOrder): Promise<{ order_id: string; created_at: Date }> {
        const rows = await this.manager.query(
            `INSERT INTO orders (tenant_id, store_id, order_number, status, source_screen_id, customer_name, note, total,
                                 payment_method, payment_status, created_by,
                                 delivery_mode, table_number, delivery_address, delivery_floor, delivery_phone, shipping_amount)
             VALUES ($1, $2, $3, 'generada', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
             RETURNING order_id, created_at`,
            [
                tenantId, order.store_id, order.order_number, order.source_screen_id, order.customer_name, order.note, order.total,
                order.payment_method, order.payment_status, order.created_by ?? null,
                order.delivery_mode, order.table_number, order.delivery_address, order.delivery_floor, order.delivery_phone,
                order.shipping_amount,
            ],
        );
        return rows[0];
    }

    // line_total is a generated column: never inserted. Un solo INSERT por lote (unnest), padres antes que hijas.
    async insertItems(tenantId: string, orderId: string, items: NewOrderItem[]): Promise<void> {
        if (items.length === 0) return;
        await this.manager.query(
            `INSERT INTO order_items (order_id, line_number, tenant_id, line_type, parent_line_number, group_id, group_name, option_id, product_id, product_name, unit_price, quantity)
             SELECT $1, v.line_number, $2, v.line_type, v.parent_line_number, v.group_id, v.group_name, v.option_id, v.product_id, v.product_name, v.unit_price, v.quantity
             FROM unnest(
                 $3::smallint[], $4::text[], $5::smallint[], $6::uuid[], $7::text[], $8::uuid[], $9::uuid[], $10::text[], $11::numeric[], $12::smallint[]
             ) AS v(line_number, line_type, parent_line_number, group_id, group_name, option_id, product_id, product_name, unit_price, quantity)
             ORDER BY v.line_number`,
            [
                orderId, tenantId,
                items.map((item) => item.line_number),
                items.map((item) => item.line_type),
                items.map((item) => item.parent_line_number),
                items.map((item) => item.group_id),
                items.map((item) => item.group_name),
                items.map((item) => item.option_id),
                items.map((item) => item.product_id),
                items.map((item) => item.product_name),
                items.map((item) => item.unit_price),
                items.map((item) => item.quantity),
            ],
        );
    }
}

const SUMMARY_SELECT = `
    SELECT o.order_id, o.order_number, o.store_id, o.status, o.customer_name, o.note, o.total,
           o.delivery_mode, o.table_number, o.shipping_amount,
           (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.order_id AND i.line_type = 'product') AS items_count,
           CASE WHEN s.screen_id IS NULL THEN NULL
                ELSE json_build_object('screen_id', s.screen_id, 'name', s.name) END AS source_screen,
           json_build_object(
               'method', o.payment_method, 'status', o.payment_status,
               'confirmed_at', o.payment_confirmed_at, 'confirmed_by', o.payment_confirmed_by,
               'refunded_at', o.refunded_at, 'refunded_by', o.refunded_by
           ) AS payment,
           o.created_at, o.status_changed_at, o.status_changed_by
    FROM orders o
    LEFT JOIN screens s ON s.screen_id = o.source_screen_id AND s.tenant_id = o.tenant_id`;

@Injectable()
export class PostgreOrderRepository implements IOrderRepository {

    constructor(
        @InjectDataSource()
        private readonly dataSource: DataSource
    ){}

    async findStoreBySlug(tenantId: string, slug: string): Promise<OrderStore | null> {
        const rows = await this.dataSource.query(
            `SELECT store_id, name, slug, whatsapp_number, timezone,
                    dine_in_enabled, pickup_enabled, delivery_enabled, shipping_amount
             FROM stores WHERE tenant_id = $1 AND slug = $2 AND is_active = true LIMIT 1`,
            [tenantId, slug],
        );
        if (!rows[0]) return null;
        const hours = await this.dataSource.query(
            `SELECT days, start_time::text AS start, end_time::text AS end
             FROM store_hours WHERE tenant_id = $1 AND store_id = $2
             ORDER BY days, start_time, end_time`,
            [tenantId, rows[0].store_id],
        );
        return {
            ...rows[0],
            opening_hours: hours.map((row: { days: number; start: string; end: string }) => ({
                days: row.days, start: row.start.slice(0, 5), end: row.end.slice(0, 5),
            })),
        };
    }

    async findStoreById(tenantId: string, storeId: string): Promise<OrderStore | null> {
        const rows = await this.dataSource.query(
            `SELECT store_id, name, slug, whatsapp_number, timezone,
                    dine_in_enabled, pickup_enabled, delivery_enabled, shipping_amount
             FROM stores WHERE tenant_id = $1 AND store_id = $2 AND is_active = true LIMIT 1`,
            [tenantId, storeId],
        );
        return rows[0] ?? null;
    }

    transaction<T>(work: (tx: IOrderTransaction) => Promise<T>): Promise<T> {
        return this.dataSource.transaction((manager) => work(new PostgreOrderTransaction(manager)));
    }

    async list(tenantId: string, filter: OrderListFilter): Promise<{ rows: OrderSummary[]; total: number }> {
        const params: unknown[] = [tenantId, filter.store_id];
        let where = 'o.tenant_id = $1 AND o.store_id = $2';
        if (filter.status) { params.push(filter.status); where += ` AND o.status = $${params.length}`; }
        if (filter.payment_status) { params.push(filter.payment_status); where += ` AND o.payment_status = $${params.length}`; }
        if (filter.from) { params.push(filter.from); where += ` AND o.created_at >= $${params.length}`; }
        if (filter.to) { params.push(filter.to); where += ` AND o.created_at < $${params.length}`; }

        const [{ total }] = await this.dataSource.query(`SELECT count(*)::int AS total FROM orders o WHERE ${where}`, params);
        const rows = await this.dataSource.query(
            `${SUMMARY_SELECT} WHERE ${where} ORDER BY o.created_at DESC, o.order_id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
            [...params, filter.limit, filter.offset],
        );
        return { rows, total };
    }

    async listBoard(tenantId: string, storeId: string): Promise<{ rows: OrderBoardRow[]; older_active_count: number }> {
        const rows: OrderBoardRow[] = await this.dataSource.query(
            `SELECT o.order_id, o.order_number, o.store_id, o.status, o.customer_name, o.note, o.total,
                    o.delivery_mode, o.table_number,
                    json_build_object('method', o.payment_method, 'status', o.payment_status) AS payment,
                    o.created_at, o.status_changed_at,
                    COALESCE((SELECT json_agg(json_build_object(
                                        'line_number', i.line_number,
                                        'line_type', i.line_type,
                                        'parent_line_number', i.parent_line_number,
                                        'group_name', i.group_name,
                                        'product_name', i.product_name,
                                        'quantity', i.quantity
                                    ) ORDER BY i.line_number)
                              FROM order_items i
                              WHERE i.tenant_id = o.tenant_id AND i.order_id = o.order_id), '[]'::json) AS items
             FROM orders o
             WHERE o.tenant_id = $1 AND o.store_id = $2
               AND o.status IN ('generada', 'en_preparacion', 'lista')
               AND o.created_at >= now() - interval '24 hours'
             ORDER BY o.created_at ASC, o.order_id ASC`,
            [tenantId, storeId],
        );
        const [{ older_active_count }] = await this.dataSource.query(
            `SELECT count(*)::int AS older_active_count
             FROM orders o
             WHERE o.tenant_id = $1 AND o.store_id = $2
               AND o.status IN ('generada', 'en_preparacion', 'lista')
               AND o.created_at < now() - interval '24 hours'`,
            [tenantId, storeId],
        );
        return { rows, older_active_count };
    }

    async findTracking(tenantId: string, orderId: string): Promise<OrderTracking | null> {
        // Sin filtro de local activo: el seguimiento sigue disponible aunque el local se desactive.
        const rows = await this.dataSource.query(
            `SELECT o.order_number, o.status, o.delivery_mode, o.table_number,
                    s.name AS store_name, s.slug AS store_slug, t.name AS tenant_name
             FROM orders o
             JOIN stores s ON s.store_id = o.store_id AND s.tenant_id = o.tenant_id
             JOIN tenants t ON t.tenant_id = o.tenant_id
             WHERE o.tenant_id = $1 AND o.order_id = $2
               AND o.created_at >= now() - interval '7 days'
             LIMIT 1`,
            [tenantId, orderId],
        );
        const row = rows[0];
        if (!row) return null;
        return {
            order_number: row.order_number,
            status: row.status,
            delivery_mode: row.delivery_mode,
            table_number: row.table_number,
            store: { name: row.store_name, slug: row.store_slug },
            tenant: { name: row.tenant_name },
        };
    }

    async findById(tenantId: string, orderId: string, tx?: SqlExecutor): Promise<OrderDetail | null> {
        const executor = tx ?? this.dataSource;
        // El resumen del cobro MP y los datos de entrega solo viajan en el detalle, no en el listado (E3-9).
        const rows = await executor.query(
            `SELECT detail.*,
                    CASE WHEN detail.delivery_mode = 'envio'
                         THEN json_build_object('address', od.delivery_address, 'floor', od.delivery_floor, 'phone', od.delivery_phone)
                         ELSE NULL END AS delivery,
                    (SELECT json_build_object(
                                'charge_id', mc.charge_id, 'mp_order_id', mc.mp_order_id, 'checkout_url', mc.checkout_url,
                                'status', mc.status, 'expires_at', mc.expires_at, 'created_at', mc.created_at)
                     FROM mercadopago_charges mc
                     WHERE mc.tenant_id = $1 AND mc.order_id = $2
                     ORDER BY mc.created_at DESC LIMIT 1) AS mercadopago_charge
             FROM (${SUMMARY_SELECT} WHERE o.tenant_id = $1 AND o.order_id = $2) detail
             JOIN orders od ON od.order_id = detail.order_id AND od.tenant_id = $1`,
            [tenantId, orderId],
        );
        if (!rows[0]) return null;
        const items = await executor.query(
            `SELECT line_number, line_type, parent_line_number, group_name, option_id, product_id, product_name, unit_price, quantity, line_total
             FROM order_items WHERE tenant_id = $1 AND order_id = $2 ORDER BY line_number`,
            [tenantId, orderId],
        );
        return { ...rows[0], items };
    }

    async changeStatus(
        tenantId: string, orderId: string, from: OrderStatus, to: OrderStatus, userId: string, tx?: SqlExecutor,
    ): Promise<boolean> {
        // For UPDATE, TypeORM's postgres driver returns [rows, affectedCount].
        const [, affected] = await (tx ?? this.dataSource).query(
            `UPDATE orders SET status = $3, status_changed_at = now(), status_changed_by = $4, updated_at = now()
             WHERE tenant_id = $1 AND order_id = $2 AND status = $5`,
            [tenantId, orderId, to, userId, from],
        );
        return affected > 0;
    }
}
