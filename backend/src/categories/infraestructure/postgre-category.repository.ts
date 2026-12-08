import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";
import { compareSlots, type AvailabilitySlot } from "src/shared/domain/schedule";
import { CategorySlotLink, CreateCategoryData, ICategoryRepository, UpdateCategoryData } from "../domain/category.repository";
import { Category } from "../domain/category.entity";
import { CategoryHasProductsError, CategoryNameTakenError } from "../domain/category.errors";
import { CategoryOrmEntity } from "./category.orm-entity";

const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';

const toCategory = (row: CategoryOrmEntity, slots: AvailabilitySlot[]): Category => ({
    category_id: row.category_id,
    name: row.name,
    sort_order: row.sort_order,
    slots,
    created_at: row.created_at,
    updated_at: row.updated_at,
});

const pgCode = (error: any): string | undefined => error?.driverError?.code ?? error?.code;

@Injectable()
export class PostgreCategoryRepository implements ICategoryRepository{

    constructor(
        @InjectRepository(CategoryOrmEntity)
        private readonly categoryDb: Repository<CategoryOrmEntity>
    ){}

    // Sin local: todas las categorias del tenant. Con local: las derivadas de los productos de su menu.
    // F4.1-D-3: con local, nombre y orden son los efectivos del menu (COALESCE).
    async findAll(tenantId: string, storeId?: string): Promise<Category[]> {
        const rows = storeId === undefined
            ? await this.categoryDb.find({ where: { tenant_id: tenantId }, order: { sort_order: 'ASC', name: 'ASC' } })
            : await this.categoryDb.manager.query(
                `SELECT c.category_id, c.tenant_id,
                        COALESCE(mc.display_name, c.name) AS name,
                        COALESCE(mc.sort_order, c.sort_order) AS sort_order,
                        c.created_at, c.updated_at
                 FROM menu_stores ms
                 JOIN menu_items mi ON mi.menu_id = ms.menu_id AND mi.tenant_id = ms.tenant_id
                 JOIN products p ON p.product_id = mi.product_id AND p.tenant_id = mi.tenant_id
                 JOIN categories c ON c.category_id = p.category_id AND c.tenant_id = p.tenant_id
                 LEFT JOIN menu_categories mc ON mc.menu_id = ms.menu_id AND mc.category_id = c.category_id AND mc.tenant_id = ms.tenant_id
                 WHERE ms.tenant_id = $1 AND ms.store_id = $2
                 GROUP BY c.category_id, mc.display_name, mc.sort_order
                 ORDER BY COALESCE(mc.sort_order, c.sort_order), c.name, c.category_id`,
                [tenantId, storeId],
            );
        if (rows.length === 0) {
            return [];
        }
        const slotsByCategory = await this.slotsByCategory(tenantId, rows.map((row: CategoryOrmEntity) => row.category_id));
        return rows.map((row: CategoryOrmEntity) => toCategory(row, slotsByCategory.get(row.category_id) ?? []));
    }

    // Una sola consulta por lote (sin N+1); TIME '24:00:00' queda como "24:00".
    async findSlotsByCategoryIds(tenantId: string, categoryIds: string[]): Promise<CategorySlotLink[]> {
        if (categoryIds.length === 0) {
            return [];
        }
        const rows = await this.categoryDb.manager.query(
            `SELECT category_id, days, start_time::text AS start, end_time::text AS end
             FROM category_availability_slots WHERE tenant_id = $1 AND category_id = ANY($2::uuid[])`,
            [tenantId, categoryIds],
        );
        return rows.map((row: { category_id: string; days: number; start: string; end: string }) => ({
            category_id: row.category_id, days: row.days, start: row.start.slice(0, 5), end: row.end.slice(0, 5),
        }));
    }

    async create(tenantId: string, data: CreateCategoryData): Promise<Category> {
        try {
            const saved = await this.categoryDb.save(this.categoryDb.create({ ...data, tenant_id: tenantId }));
            return toCategory(saved, []);
        } catch (error) {
            throw this.mapNameConflict(error);
        }
    }

    async update(tenantId: string, categoryId: string, data: UpdateCategoryData): Promise<Category | null> {
        const { slots, ...rest } = data;
        // TypeORM binds undefined keys as NULL; drop them so a partial PATCH keeps the other columns.
        const changes = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined));
        const where = { category_id: categoryId, tenant_id: tenantId };

        // La categoria y sus franjas se persisten o se revierten juntos.
        const found = await this.categoryDb.manager.transaction(async (manager) => {
            // F4-N2: el lock serializa PATCH concurrentes antes de reemplazar las franjas (espejo de F3-D-6).
            const locked = await manager.query(
                'SELECT category_id FROM categories WHERE category_id = $1 AND tenant_id = $2 FOR UPDATE',
                [categoryId, tenantId],
            );
            if (locked.length === 0) {
                return false;
            }
            const repo = manager.getRepository(CategoryOrmEntity);
            if (Object.keys(changes).length > 0) {
                try {
                    const result = await repo.update(where, changes);
                    if (result.affected === 0) {
                        return false;
                    }
                } catch (error) {
                    throw this.mapNameConflict(error);
                }
            } else {
                // PATCH que solo cambia franjas: el UPDATE de updated_at confirma que la categoria sigue en el tenant.
                const result = await repo.update(where, { updated_at: new Date() });
                if (result.affected === 0) {
                    return false;
                }
            }
            if (slots !== undefined) {
                await this.replaceSlots(manager, tenantId, categoryId, slots);
            }
            return true;
        });
        if (!found) {
            return null;
        }
        return this.findOne(tenantId, categoryId);
    }

    async delete(tenantId: string, categoryId: string): Promise<boolean> {
        try {
            const result = await this.categoryDb.delete({ category_id: categoryId, tenant_id: tenantId });
            return result.affected !== 0;
        } catch (error) {
            throw pgCode(error) === FOREIGN_KEY_VIOLATION ? new CategoryHasProductsError() : error;
        }
    }

    private async findOne(tenantId: string, categoryId: string): Promise<Category | null> {
        const row = await this.categoryDb.findOne({ where: { category_id: categoryId, tenant_id: tenantId } });
        if (!row) {
            return null;
        }
        const slotsByCategory = await this.slotsByCategory(tenantId, [categoryId]);
        return toCategory(row, slotsByCategory.get(categoryId) ?? []);
    }

    private async slotsByCategory(tenantId: string, categoryIds: string[]): Promise<Map<string, AvailabilitySlot[]>> {
        const byCategory = new Map<string, AvailabilitySlot[]>();
        for (const link of await this.findSlotsByCategoryIds(tenantId, categoryIds)) {
            const slots = byCategory.get(link.category_id) ?? [];
            slots.push({ days: link.days, start: link.start, end: link.end });
            byCategory.set(link.category_id, slots);
        }
        for (const slots of byCategory.values()) {
            slots.sort(compareSlots);
        }
        return byCategory;
    }

    // Reemplazo atomico del conjunto de franjas; "end" es palabra reservada, por eso los alias s/e.
    private async replaceSlots(manager: EntityManager, tenantId: string, categoryId: string, slots: AvailabilitySlot[]): Promise<void> {
        await manager.query('DELETE FROM category_availability_slots WHERE category_id = $1 AND tenant_id = $2', [categoryId, tenantId]);
        await manager.query(
            `INSERT INTO category_availability_slots (category_id, tenant_id, days, start_time, end_time)
             SELECT $1, $2, d.days, d.s::time, d.e::time
             FROM unnest($3::smallint[], $4::text[], $5::text[]) AS d(days, s, e)`,
            [categoryId, tenantId, slots.map((s) => s.days), slots.map((s) => s.start), slots.map((s) => s.end)],
        );
    }

    private mapNameConflict(error: unknown) {
        return pgCode(error) === UNIQUE_VIOLATION ? new CategoryNameTakenError() : error;
    }
}
