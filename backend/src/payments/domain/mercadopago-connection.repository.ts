import type { SqlExecutor } from "src/db/unit-of-work";

export const MERCADOPAGO_CONNECTION_REPOSITORY = Symbol("MERCADOPAGO_CONNECTION_REPOSITORY");

export type MercadoPagoConnectionStatus = "connected" | "disconnected";

export interface MercadoPagoConnection {
    tenant_id: string;
    mp_user_id: string;
    access_token_enc: string;
    webhook_secret_enc: string | null;
    mp_nickname: string | null;
    mp_site_id: string | null;
    status: MercadoPagoConnectionStatus;
}

export interface NewMercadoPagoConnection {
    tenant_id: string;
    mp_user_id: string;
    access_token_enc: string;
    // null conserva el secreto ya guardado al recargar credenciales (PP9).
    webhook_secret_enc: string | null;
    mp_nickname: string | null;
    mp_site_id: string | null;
    connected_by: string;
}

export interface IMercadoPagoConnectionRepository {
    // Lectura simple: el token propio no se renueva, no hace falta bloquear la fila.
    findConnection(tenantId: string): Promise<MercadoPagoConnection | null>;
    findTenantByMpUserId(mpUserId: string): Promise<string | null>;
    upsertConnection(tx: SqlExecutor, connection: NewMercadoPagoConnection): Promise<void>;
    markDisconnected(tx: SqlExecutor, tenantId: string): Promise<void>;
    setMercadoPagoEnabled(tx: SqlExecutor, tenantId: string, enabled: boolean): Promise<void>;
}
