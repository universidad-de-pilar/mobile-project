import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";
import {
    groupProductOptionGroups, type ProductOptionGroup, type ProductOptionGroupLink, type ProductOptionLink,
} from "src/option-groups/domain/option-group.entity";
import { groupPricesByProduct, type ConditionalPrice } from "src/shared/domain/pricing";
import { compareSlots, type AvailabilitySlot } from "src/shared/domain/schedule";
import { CatalogLine, CategorySlotLink, CreateProductData, IProductRepository, ProductFilters, ProductPriceLink, ProductPriceSlotLink, ProductSlotLink, ProductTagLink, UpdateProductData } from "../domain/product.repository";
import { Product } from "../domain/product.entity";
import { skuAlreadyExists } from "../domain/product.errors";
import { Tag } from "../domain/product-tag";
import { ProductOrmEntity } from "./product.orm-entity";

const UNIQUE_VIOLATION = '23505';
const pgCode = (error: any): string | undefined => error?.driverError?.code ?? error?.code;

const toProduct = (
    row: ProductOrmEntity,
    tags: string[],
    slots: AvailabilitySlot[],
    prices: ConditionalPrice[],
    optionGroups: ProductOptionGroup[],
): Product => ({
    product_id: row.product_id,
    category_id: row.category_id,
    name: row.name,
    description: row.description,
    price: row.price,
    image_path: row.image_path,
    sku: row.sku,
    tags,
    slots,
    prices,
    option_groups: optionGroups,
    created_at: row.created_at,
    updated_at: row.updated_at,
});

@Injectable()
export class PostgreProductRepository implements IProductRepository{

    constructor(
        @InjectRepository(ProductOrmEntity)
        private readonly productDb: Repository<ProductOrmEntity>
    ){}

    // Con store_id: productos del menu del local, en el orden del menu y con el agotado por lote.
    // Sin store_id: todos los productos del tenant (entidad de tenant), por nombre.
    async findAll(tenantId: string, filters: ProductFilters): Promise<Product[]> {
        if (filters.store_id === undefined) {
            const rows = await this.productDb.find({
                where: {
                    tenant_id: tenantId,
                    ...(filters.category_id !== undefined && { category_id: filters.category_id }),
                },
                order: { name: 'ASC' },
            });
            return this.withDetails(tenantId, rows);
        }

        const categoryFilter = filters.category_id !== undefined ? ' AND p.category_id = $3' : '';
        const params = filters.category_id !== undefined
            ? [tenantId, filters.store_id, filters.category_id]
            : [tenantId, filters.store_id];
        const rows = await this.productDb.manager.query(
            `SELECT p.*, (so.product_id IS NOT NULL) AS sold_out
             FROM menu_stores ms
             JOIN menu_items mi ON mi.menu_id = ms.menu_id AND mi.tenant_id = ms.tenant_id
             JOIN products p ON p.product_id = mi.product_id AND p.tenant_id = mi.tenant_id
             LEFT JOIN product_store_sold_out so ON so.product_id = p.product_id AND so.store_id = ms.store_id
             WHERE ms.tenant_id = $1 AND ms.store_id = $2${categoryFilter}
             ORDER BY mi.sort_order, p.name, p.product_id`,
            params,
        );
        const products = await this.withDetails(tenantId, rows);
        // El agotado viene en la misma consulta por lote que los productos (sin N+1).
        const soldOut = new Map(rows.map((row: { product_id: string; sold_out: boolean }) => [row.product_id, row.sold_out]));
        return products.map((product) => ({ ...product, sold_out: Boolean(soldOut.get(product.product_id)) }));
    }

    // F4: el producto es del tenant; el detalle no incluye sold_out.
    async findOne(tenantId: string, productId: string): Promise<Product | null> {
        const row = await this.productDb.findOne({ where: { product_id: productId, tenant_id: tenantId } });
        if (!row) {
            return null;
        }
        const [product] = await this.withDetails(tenantId, [row]);
        return product;
    }

    // Las categorias se derivan de los productos incluidos en el menu y se excluyen los agotados del local.
    // F4.1-D-3: nombre y orden efectivos del menu (COALESCE degenera al valor del tenant sin personalizacion).
    // Las etiquetas y franjas se cargan aparte (withDetails) para no tocar la consulta caliente ni su indice.
    findCatalog(tenantId: string, storeId: string): Promise<CatalogLine[]> {
        return this.productDb.manager.query(
            `SELECT c.category_id, COALESCE(mc.display_name, c.name) AS category_name, p.product_id, p.name, p.description, p.price, p.image_path
             FROM menu_stores ms
             JOIN menu_items mi ON mi.menu_id = ms.menu_id AND mi.tenant_id = ms.tenant_id
             JOIN products p ON p.product_id = mi.product_id AND p.tenant_id = mi.tenant_id
             JOIN categories c ON c.category_id = p.category_id AND c.tenant_id = p.tenant_id
             LEFT JOIN menu_categories mc ON mc.menu_id = ms.menu_id AND mc.category_id = c.category_id AND mc.tenant_id = ms.tenant_id
             LEFT JOIN product_store_sold_out so ON so.product_id = p.product_id AND so.store_id = ms.store_id
             WHERE ms.tenant_id = $1 AND ms.store_id = $2 AND so.product_id IS NULL
             ORDER BY COALESCE(mc.sort_order, c.sort_order), c.name, c.category_id, mi.sort_order, p.name, p.product_id`,
            [tenantId, storeId],
        );
    }

    async isCategoryOfTenant(tenantId: string, categoryId: string): Promise<boolean> {
        const rows = await this.productDb.manager.query(
            'SELECT 1 FROM categories WHERE category_id = $1 AND tenant_id = $2 LIMIT 1',
            [categoryId, tenantId],
        );
        return rows.length > 0;
    }

    async skuTaken(tenantId: string, sku: string, exceptProductId?: string): Promise<boolean> {
        const rows = await this.productDb.manager.query(
            'SELECT 1 FROM products WHERE tenant_id = $1 AND lower(sku) = lower($2) AND ($3::uuid IS NULL OR product_id <> $3) LIMIT 1',
            [tenantId, sku, exceptProductId ?? null],
        );
        return rows.length > 0;
    }

    listTags(): Promise<Tag[]> {
        return this.productDb.manager.query(
            'SELECT code, label_es, icon, color, sort_order, is_active FROM tags ORDER BY sort_order, code',
        );
    }

    // Sin orden: el consumidor lo aplica con tags.sort_order. Una sola consulta por lote (sin N+1).
    findTagsByProductIds(tenantId: string, productIds: string[]): Promise<ProductTagLink[]> {
        return this.productDb.manager.query(
            'SELECT product_id, tag_code FROM product_tags WHERE tenant_id = $1 AND product_id = ANY($2::uuid[])',
            [tenantId, productIds],
        );
    }

    // Una sola consulta por lote (sin N+1); TIME '24:00:00' queda como "24:00".
    async findSlotsByProductIds(tenantId: string, productIds: string[]): Promise<ProductSlotLink[]> {
        if (productIds.length === 0) {
            return [];
        }
        const rows = await this.productDb.manager.query(
            `SELECT product_id, days, start_time::text AS start, end_time::text AS end
             FROM product_availability_slots WHERE tenant_id = $1 AND product_id = ANY($2::uuid[])`,
            [tenantId, productIds],
        );
        return rows.map((row: { product_id: string; days: number; start: string; end: string }) => ({
            product_id: row.product_id, days: row.days, start: row.start.slice(0, 5), end: row.end.slice(0, 5),
        }));
    }

    // El catalogo publico necesita las franjas de las categorias de sus lineas; misma forma que las de producto.
    async findSlotsByCategoryIds(tenantId: string, categoryIds: string[]): Promise<CategorySlotLink[]> {
        if (categoryIds.length === 0) {
            return [];
        }
        const rows = await this.productDb.manager.query(
            `SELECT category_id, days, start_time::text AS start, end_time::text AS end
             FROM category_availability_slots WHERE tenant_id = $1 AND category_id = ANY($2::uuid[])`,
            [tenantId, categoryIds],
        );
        return rows.map((row: { category_id: string; days: number; start: string; end: string }) => ({
            category_id: row.category_id, days: row.days, start: row.start.slice(0, 5), end: row.end.slice(0, 5),
        }));
    }

    // Una sola consulta por lote (sin N+1); DATE queda como "YYYY-MM-DD".
    async findPricesByProductIds(tenantId: string, productIds: string[]): Promise<ProductPriceLink[]> {
        if (productIds.length === 0) {
            return [];
        }
        const rows = await this.productDb.manager.query(
            `SELECT product_id, price_id, amount, to_char(valid_from, 'YYYY-MM-DD') AS "from", to_char(valid_to, 'YYYY-MM-DD') AS "to"
             FROM product_prices WHERE tenant_id = $1 AND product_id = ANY($2::uuid[])`,
            [tenantId, productIds],
        );
        return rows.map((row: ProductPriceLink) => ({ ...row, from: row.from ?? null, to: row.to ?? null }));
    }

    // Franjas de un lote de precios; misma forma que las de producto.
    async findPriceSlotsByPriceIds(tenantId: string, priceIds: string[]): Promise<ProductPriceSlotLink[]> {
        if (priceIds.length === 0) {
            return [];
        }
        const rows = await this.productDb.manager.query(
            `SELECT price_id, days, start_time::text AS start, end_time::text AS end
             FROM product_price_slots WHERE tenant_id = $1 AND price_id = ANY($2::uuid[])`,
            [tenantId, priceIds],
        );
        return rows.map((row: { price_id: string; days: number; start: string; end: string }) => ({
            price_id: row.price_id, days: row.days, start: row.start.slice(0, 5), end: row.end.slice(0, 5),
        }));
    }

    // Asignaciones producto -> grupo por lote (sin N+1), en el orden del producto.
    findOptionGroupsByProductIds(tenantId: string, productIds: string[]): Promise<ProductOptionGroupLink[]> {
        if (productIds.length === 0) {
            return Promise.resolve([]);
        }
        return this.productDb.manager.query<ProductOptionGroupLink[]>(
            `SELECT pog.product_id, og.group_id, og.name, og.kind, og.selection_type, og.min_select, og.max_select
             FROM product_option_groups pog
             JOIN option_groups og ON og.group_id = pog.group_id AND og.tenant_id = pog.tenant_id
             WHERE pog.tenant_id = $1 AND pog.product_id = ANY($2::uuid[])
             ORDER BY pog.product_id, pog.sort_order, pog.group_id`,
            [tenantId, productIds],
        );
    }

    // Opciones de un lote de grupos (sin N+1); el catalogo publico filtra las inactivas.
    findOptionsByGroupIds(tenantId: string, groupIds: string[]): Promise<ProductOptionLink[]> {
        if (groupIds.length === 0) {
            return Promise.resolve([]);
        }
        return this.productDb.manager.query<ProductOptionLink[]>(
            `SELECT group_id, option_id, name, price_delta, is_default, max_quantity, is_active, sort_order
             FROM options WHERE tenant_id = $1 AND group_id = ANY($2::uuid[])
             ORDER BY group_id, sort_order, option_id`,
            [tenantId, groupIds],
        );
    }

    findOwnedOptionGroups(tenantId: string, groupIds: string[]): Promise<{ group_id: string; kind: string }[]> {
        if (groupIds.length === 0) {
            return Promise.resolve([]);
        }
        return this.productDb.manager.query<{ group_id: string; kind: string }[]>(
            'SELECT group_id, kind FROM option_groups WHERE tenant_id = $1 AND group_id = ANY($2::uuid[])',
            [tenantId, groupIds],
        );
    }

    async create(tenantId: string, data: CreateProductData): Promise<Product> {
        const { tag_codes, slots, prices, option_group_ids, ...fields } = data;
        // El producto, sus etiquetas, sus franjas, sus precios y sus grupos se persisten o se revierten juntos.
        const productId = await this.productDb.manager.transaction(async (manager) => {
            const repo = manager.getRepository(ProductOrmEntity);
            const saved = await repo.save(repo.create({ ...fields, tenant_id: tenantId })).catch(this.mapSkuConflict);
            await this.replaceTags(manager, tenantId, saved.product_id, tag_codes ?? []);
            await this.replaceSlots(manager, tenantId, saved.product_id, slots ?? []);
            await this.replacePrices(manager, tenantId, saved.product_id, prices ?? []);
            await this.replaceProductOptionGroups(manager, tenantId, saved.product_id, option_group_ids ?? []);
            return saved.product_id;
        });
        // Reload so price comes back as NUMERIC(12,2) text ("1500" -> "1500.00").
        return (await this.findOne(tenantId, productId))!;
    }

    async update(tenantId: string, productId: string, data: UpdateProductData): Promise<Product | null> {
        const { tag_codes, slots, prices, option_group_ids, ...rest } = data;
        // TypeORM binds undefined keys as NULL; drop them. null (e.g. description) is kept.
        const changes = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined));

        const found = await this.productDb.manager.transaction(async (manager) => {
            // F3-D-6: el lock serializa PATCH concurrentes antes de reemplazar precios, franjas y etiquetas.
            const locked = await manager.query(
                'SELECT product_id FROM products WHERE product_id = $1 AND tenant_id = $2 FOR UPDATE',
                [productId, tenantId],
            );
            if (locked.length === 0) {
                return false;
            }
            const repo = manager.getRepository(ProductOrmEntity);
            if (Object.keys(changes).length > 0) {
                await repo.update({ product_id: productId, tenant_id: tenantId }, changes).catch(this.mapSkuConflict);
            } else {
                // PATCH que solo cambia etiquetas, franjas o precios: se refresca updated_at igual que antes.
                await repo.update({ product_id: productId, tenant_id: tenantId }, { updated_at: new Date() });
            }
            if (tag_codes !== undefined) {
                await this.replaceTags(manager, tenantId, productId, tag_codes);
            }
            if (slots !== undefined) {
                await this.replaceSlots(manager, tenantId, productId, slots);
            }
            if (prices !== undefined) {
                await this.replacePrices(manager, tenantId, productId, prices);
            }
            if (option_group_ids !== undefined) {
                await this.replaceProductOptionGroups(manager, tenantId, productId, option_group_ids);
            }
            return true;
        });
        if (!found) {
            return null;
        }
        return this.findOne(tenantId, productId);
    }

    // Red de seguridad ante una carrera: el indice unico de sku es la garantia final.
    private mapSkuConflict(error: unknown): never {
        throw pgCode(error) === UNIQUE_VIOLATION ? skuAlreadyExists() : error;
    }

    // Reemplazo atomico: un unnest vacio no inserta filas, asi que [] deja el producto sin etiquetas.
    private async replaceTags(manager: EntityManager, tenantId: string, productId: string, tagCodes: string[]): Promise<void> {
        await manager.query('DELETE FROM product_tags WHERE product_id = $1 AND tenant_id = $2', [productId, tenantId]);
        await manager.query(
            'INSERT INTO product_tags (product_id, tenant_id, tag_code) SELECT $1, $2, unnest($3::varchar[]) WHERE $3 IS NOT NULL',
            [productId, tenantId, tagCodes],
        );
    }

    // Reemplazo atomico del conjunto de franjas; "end" es palabra reservada, por eso los alias s/e.
    private async replaceSlots(manager: EntityManager, tenantId: string, productId: string, slots: AvailabilitySlot[]): Promise<void> {
        await manager.query('DELETE FROM product_availability_slots WHERE product_id = $1 AND tenant_id = $2', [productId, tenantId]);
        await manager.query(
            `INSERT INTO product_availability_slots (product_id, tenant_id, days, start_time, end_time)
             SELECT $1, $2, d.days, d.s::time, d.e::time
             FROM unnest($3::smallint[], $4::text[], $5::text[]) AS d(days, s, e)`,
            [productId, tenantId, slots.map((s) => s.days), slots.map((s) => s.start), slots.map((s) => s.end)],
        );
    }

    // Reemplazo atomico del conjunto de precios; el DELETE con CASCADE borra sus franjas.
    // Hasta 20 precios por producto, asi que el bucle queda acotado.
    private async replacePrices(manager: EntityManager, tenantId: string, productId: string, prices: ConditionalPrice[]): Promise<void> {
        await manager.query('DELETE FROM product_prices WHERE product_id = $1 AND tenant_id = $2', [productId, tenantId]);
        for (const price of prices) {
            const rows = await manager.query(
                `INSERT INTO product_prices (product_id, tenant_id, amount, valid_from, valid_to)
                 VALUES ($1, $2, $3, $4::date, $5::date) RETURNING price_id`,
                [productId, tenantId, price.amount, price.from, price.to],
            );
            const priceId = rows[0].price_id;
            await manager.query(
                `INSERT INTO product_price_slots (price_id, tenant_id, days, start_time, end_time)
                 SELECT $1, $2, d.days, d.s::time, d.e::time
                 FROM unnest($3::smallint[], $4::text[], $5::text[]) AS d(days, s, e)`,
                [priceId, tenantId, price.slots.map((s) => s.days), price.slots.map((s) => s.start), price.slots.map((s) => s.end)],
            );
        }
    }

    // Reemplazo atomico del conjunto de grupos; el orden del arreglo es el sort_order del producto.
    private async replaceProductOptionGroups(manager: EntityManager, tenantId: string, productId: string, groupIds: string[]): Promise<void> {
        await manager.query('DELETE FROM product_option_groups WHERE product_id = $1 AND tenant_id = $2', [productId, tenantId]);
        if (groupIds.length === 0) {
            return;
        }
        await manager.query(
            `INSERT INTO product_option_groups (product_id, group_id, tenant_id, sort_order)
             SELECT $1, g.group_id, $2, (g.position - 1)::int
             FROM unnest($3::uuid[]) WITH ORDINALITY AS g(group_id, position)`,
            [productId, tenantId, groupIds],
        );
    }

    // Etiquetas, franjas, precios y grupos de opciones en un lote; el orden de las franjas es days, start, end.
    private async withDetails(tenantId: string, rows: ProductOrmEntity[]): Promise<Product[]> {
        if (rows.length === 0) {
            return [];
        }
        const ids = rows.map((row) => row.product_id);
        const [links, tags, slotLinks, priceLinks, optionGroupLinks] = await Promise.all([
            this.findTagsByProductIds(tenantId, ids),
            this.listTags(),
            this.findSlotsByProductIds(tenantId, ids),
            this.findPricesByProductIds(tenantId, ids),
            this.findOptionGroupsByProductIds(tenantId, ids),
        ]);
        const priceSlotLinks = await this.findPriceSlotsByPriceIds(tenantId, priceLinks.map((price) => price.price_id));
        const optionLinks = await this.findOptionsByGroupIds(
            tenantId,
            [...new Set(optionGroupLinks.map((group) => group.group_id))],
        );
        const order = new Map(tags.map((tag, index) => [tag.code, index]));
        const tagsByProduct = new Map<string, string[]>();
        for (const link of links) {
            const codes = tagsByProduct.get(link.product_id);
            if (codes) {
                codes.push(link.tag_code);
            } else {
                tagsByProduct.set(link.product_id, [link.tag_code]);
            }
        }
        const slotsByProduct = new Map<string, AvailabilitySlot[]>();
        for (const link of slotLinks) {
            const slots = slotsByProduct.get(link.product_id) ?? [];
            slots.push({ days: link.days, start: link.start, end: link.end });
            slotsByProduct.set(link.product_id, slots);
        }
        const pricesByProduct = groupPricesByProduct(priceLinks, priceSlotLinks);
        const optionGroupsByProduct = groupProductOptionGroups(optionGroupLinks, optionLinks);
        return rows.map((row) =>
            toProduct(
                row,
                (tagsByProduct.get(row.product_id) ?? []).sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)),
                (slotsByProduct.get(row.product_id) ?? []).sort(compareSlots),
                pricesByProduct.get(row.product_id) ?? [],
                optionGroupsByProduct.get(row.product_id) ?? [],
            ),
        );
    }

    async delete(tenantId: string, productId: string): Promise<Product | null> {
        const product = await this.findOne(tenantId, productId);
        if (!product) {
            return null;
        }
        const result = await this.productDb.delete({ product_id: productId, tenant_id: tenantId });
        return result.affected === 0 ? null : product;
    }

    // Idempotente: marcar agotado inserta una sola vez; desmarcar borra si existe.
    async setSoldOut(tenantId: string, productId: string, storeId: string, soldOut: boolean): Promise<void> {
        if (soldOut) {
            await this.productDb.manager.query(
                `INSERT INTO product_store_sold_out (product_id, store_id, tenant_id)
                 VALUES ($1, $2, $3) ON CONFLICT (product_id, store_id) DO NOTHING`,
                [productId, storeId, tenantId],
            );
            return;
        }
        await this.productDb.manager.query(
            'DELETE FROM product_store_sold_out WHERE product_id = $1 AND store_id = $2 AND tenant_id = $3',
            [productId, storeId, tenantId],
        );
    }
}
