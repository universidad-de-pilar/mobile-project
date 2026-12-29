import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import type { SqlExecutor } from "src/db/unit-of-work";
import type { AvailabilitySlot } from "src/shared/domain/schedule";
import { atLeastOneDeliveryMode } from "../domain/store.errors";
import { keepsDeliveryMode } from "../domain/store-modes";
import { IStoreRepository, StorePatch, StoreRow } from "../domain/store.repository";

const COLUMNS = 'store_id, name, slug, address, phone, whatsapp_number, timezone, dine_in_enabled, pickup_enabled, delivery_enabled, shipping_amount, is_active, created_at';
const UPDATABLE = ['name', 'address', 'phone', 'whatsapp_number', 'timezone', 'dine_in_enabled', 'pickup_enabled', 'delivery_enabled', 'shipping_amount'] as const;
const HOURS_SQL = `SELECT store_id, days, start_time::text AS start, end_time::text AS end
    FROM store_hours WHERE tenant_id = $1 ORDER BY store_id, days, start_time, end_time`;

const toHours = (row: { days: number; start: string; end: string }): AvailabilitySlot => ({
    days: row.days, start: row.start.slice(0, 5), end: row.end.slice(0, 5),
});

@Injectable()
export class PostgreStoreRepository implements IStoreRepository {

    constructor(@InjectDataSource() private readonly dataSource: DataSource){}

    async list(tenantId: string): Promise<StoreRow[]> {
        const stores = await this.dataSource.query(
            `SELECT ${COLUMNS} FROM stores WHERE tenant_id = $1 ORDER BY created_at, store_id`,
            [tenantId],
        );
        if (stores.length === 0) return [];
        const hours = await this.dataSource.query(HOURS_SQL, [tenantId]);
        const byStore = new Map<string, AvailabilitySlot[]>();
        for (const row of hours as (AvailabilitySlot & { store_id: string })[]){
            const list = byStore.get(row.store_id) ?? [];
            list.push(toHours(row));
            byStore.set(row.store_id, list);
        }
        return stores.map((store: StoreRow) => ({ ...store, opening_hours: byStore.get(store.store_id) ?? [] }));
    }

    async findById(tenantId: string, storeId: string): Promise<StoreRow | null> {
        const rows = await this.dataSource.query(
            `SELECT ${COLUMNS} FROM stores WHERE tenant_id = $1 AND store_id = $2`,
            [tenantId, storeId],
        );
        if (!rows[0]) return null;
        return this.withHours(this.dataSource, tenantId, rows[0]);
    }

    // Locking first serializes concurrent patches; columns, modes and store_hours change in one transaction.
    update(tenantId: string, storeId: string, patch: StorePatch): Promise<StoreRow | null> {
        return this.dataSource.transaction(async (manager) => {
            const locked = await manager.query(
                `SELECT ${COLUMNS} FROM stores WHERE tenant_id = $1 AND store_id = $2 FOR UPDATE`,
                [tenantId, storeId],
            );
            const current: StoreRow | undefined = locked[0];
            if (!current) return null;
            if (!keepsDeliveryMode(current, patch)) throw atLeastOneDeliveryMode();

            const fields = UPDATABLE.filter((field) => patch[field] !== undefined);
            let row: StoreRow = current;
            if (fields.length > 0){
                const sets = fields.map((field, i) => `${field} = $${i + 3}`).join(', ');
                // pg returns [rows, affectedCount] for UPDATE
                const [rows] = await manager.query(
                    `UPDATE stores SET ${sets} WHERE tenant_id = $1 AND store_id = $2 RETURNING ${COLUMNS}`,
                    [tenantId, storeId, ...fields.map((field) => patch[field])],
                );
                row = rows[0];
            }

            if (patch.opening_hours !== undefined){
                await manager.query(
                    'DELETE FROM store_hours WHERE tenant_id = $1 AND store_id = $2',
                    [tenantId, storeId],
                );
                if (patch.opening_hours.length > 0){
                    await manager.query(
                        `INSERT INTO store_hours (store_id, tenant_id, days, start_time, end_time)
                         SELECT $1, $2, v.days, v.start_time, v.end_time
                         FROM unnest($3::smallint[], $4::time[], $5::time[]) AS v(days, start_time, end_time)`,
                        [
                            storeId, tenantId,
                            patch.opening_hours.map((slot) => slot.days),
                            patch.opening_hours.map((slot) => slot.start),
                            patch.opening_hours.map((slot) => slot.end),
                        ],
                    );
                }
            }
            return this.withHours(manager, tenantId, row);
        });
    }

    private async withHours(executor: SqlExecutor, tenantId: string, store: StoreRow): Promise<StoreRow> {
        const rows = await executor.query(
            `SELECT days, start_time::text AS start, end_time::text AS end
             FROM store_hours WHERE tenant_id = $1 AND store_id = $2
             ORDER BY days, start_time, end_time`,
            [tenantId, store.store_id],
        );
        return { ...store, opening_hours: (rows as { days: number; start: string; end: string }[]).map(toHours) };
    }
}
