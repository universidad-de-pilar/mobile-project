import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import type { SqlExecutor } from "src/db/unit-of-work";
import type {
    IMercadoPagoConnectionRepository,
    MercadoPagoConnection,
    NewMercadoPagoConnection,
} from "../domain/mercadopago-connection.repository";

const CONNECTION_COLUMNS =
    "tenant_id, mp_user_id, access_token_enc, webhook_secret_enc, mp_nickname, mp_site_id, status";

@Injectable()
export class PostgreMercadoPagoConnectionRepository implements IMercadoPagoConnectionRepository {
    constructor(
        @InjectDataSource()
        private readonly dataSource: DataSource,
    ) {}

    async findConnection(tenantId: string): Promise<MercadoPagoConnection | null> {
        const rows = await this.dataSource.query(
            `SELECT ${CONNECTION_COLUMNS} FROM mercadopago_connections WHERE tenant_id = $1`,
            [tenantId],
        );
        return rows[0] ?? null;
    }

    async findTenantByMpUserId(mpUserId: string): Promise<string | null> {
        const rows = await this.dataSource.query("SELECT tenant_id FROM mercadopago_connections WHERE mp_user_id = $1", [mpUserId]);
        return rows[0]?.tenant_id ?? null;
    }

    async upsertConnection(tx: SqlExecutor, connection: NewMercadoPagoConnection): Promise<void> {
        // Un webhook_secret_enc NULL no pisa el secreto ya guardado: recargar sin secreto lo conserva (PP9).
        await tx.query(
            `INSERT INTO mercadopago_connections
                 (tenant_id, mp_user_id, access_token_enc, webhook_secret_enc, mp_nickname, mp_site_id, status, connected_by, connected_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, 'connected', $7, now(), now())
             ON CONFLICT (tenant_id) DO UPDATE SET
                 mp_user_id = EXCLUDED.mp_user_id,
                 access_token_enc = EXCLUDED.access_token_enc,
                 webhook_secret_enc = COALESCE(EXCLUDED.webhook_secret_enc, mercadopago_connections.webhook_secret_enc),
                 mp_nickname = EXCLUDED.mp_nickname,
                 mp_site_id = EXCLUDED.mp_site_id,
                 status = 'connected',
                 connected_by = EXCLUDED.connected_by,
                 connected_at = now(),
                 updated_at = now()`,
            [
                connection.tenant_id, connection.mp_user_id, connection.access_token_enc, connection.webhook_secret_enc,
                connection.mp_nickname, connection.mp_site_id, connection.connected_by,
            ],
        );
    }

    async markDisconnected(tx: SqlExecutor, tenantId: string): Promise<void> {
        await tx.query(
            "UPDATE mercadopago_connections SET status = 'disconnected', updated_at = now() WHERE tenant_id = $1",
            [tenantId],
        );
    }

    async setMercadoPagoEnabled(tx: SqlExecutor, tenantId: string, enabled: boolean): Promise<void> {
        await tx.query("UPDATE tenants SET mercadopago_enabled = $2 WHERE tenant_id = $1", [tenantId, enabled]);
    }
}
