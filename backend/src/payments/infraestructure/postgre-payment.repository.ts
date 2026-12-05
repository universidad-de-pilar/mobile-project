import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import type { SqlExecutor } from "src/db/unit-of-work";
import type { PaymentMethodsConfig } from "../domain/payment-methods";
import type { IPaymentRepository, OrderPaymentState } from "../domain/payment.repository";

@Injectable()
export class PostgrePaymentRepository implements IPaymentRepository {
    constructor(
        @InjectDataSource()
        private readonly dataSource: DataSource,
    ) {}

    async getConfig(tenantId: string): Promise<PaymentMethodsConfig> {
        const rows = await this.dataSource.query(
            `SELECT t.cash_enabled, t.mercadopago_enabled, coalesce(c.status, 'none') AS mp_connection,
                    c.mp_nickname, c.mp_site_id, COALESCE((c.webhook_secret_enc IS NOT NULL), false) AS mp_webhook_secret_loaded
             FROM tenants t
             LEFT JOIN mercadopago_connections c ON c.tenant_id = t.tenant_id
             WHERE t.tenant_id = $1`,
            [tenantId],
        );
        return rows[0];
    }

    async updateCash(tenantId: string, cash: boolean): Promise<PaymentMethodsConfig> {
        const rows = await this.dataSource.query(
            `WITH updated AS (
                 UPDATE tenants SET cash_enabled = $2 WHERE tenant_id = $1
                 RETURNING tenant_id, cash_enabled, mercadopago_enabled
             )
             SELECT u.cash_enabled, u.mercadopago_enabled, coalesce(c.status, 'none') AS mp_connection,
                    c.mp_nickname, c.mp_site_id, COALESCE((c.webhook_secret_enc IS NOT NULL), false) AS mp_webhook_secret_loaded
             FROM updated u
             LEFT JOIN mercadopago_connections c ON c.tenant_id = u.tenant_id`,
            [tenantId, cash],
        );
        return rows[0];
    }

    async disableMercadoPago(tenantId: string, cash: boolean): Promise<PaymentMethodsConfig> {
        // El DELETE de la conexion y el UPDATE del comercio son una sola sentencia atomica.
        const rows = await this.dataSource.query(
            `WITH deleted AS (
                 DELETE FROM mercadopago_connections WHERE tenant_id = $1
             )
             UPDATE tenants SET cash_enabled = $2, mercadopago_enabled = false WHERE tenant_id = $1
             RETURNING cash_enabled, mercadopago_enabled, 'none'::text AS mp_connection,
                       null::text AS mp_nickname, null::text AS mp_site_id, false AS mp_webhook_secret_loaded`,
            [tenantId, cash],
        );
        return rows[0];
    }

    findOrderPayment(tenantId: string, orderId: string, tx?: SqlExecutor): Promise<OrderPaymentState | null> {
        // Con transaccion se bloquea la fila: un cobro concurrente espera y su WHERE la descarta.
        const lock = tx ? ' FOR UPDATE' : '';
        return (tx ?? this.dataSource)
            .query(
                `SELECT store_id, status, payment_method, payment_status FROM orders
             WHERE tenant_id = $1 AND order_id = $2${lock}`,
                [tenantId, orderId],
            )
            .then((rows) => rows[0] ?? null);
    }

    async confirmCash(tenantId: string, orderId: string, userId: string): Promise<boolean> {
        // For UPDATE, TypeORM's postgres driver returns [rows, affectedCount].
        // El UPDATE condicional evita confirmar dos veces y no cobra una orden cancelada, aunque el pago siga pendiente.
        const [, affected] = await this.dataSource.query(
            `UPDATE orders SET payment_method = 'cash', payment_status = 'confirmado',
                    payment_confirmed_at = now(), payment_confirmed_by = $3, updated_at = now()
             WHERE tenant_id = $1 AND order_id = $2 AND payment_status = 'pendiente' AND status <> 'cancelada'`,
            [tenantId, orderId, userId],
        );
        return affected > 0;
    }

    async markRefunded(tenantId: string, orderId: string, userId: string): Promise<boolean> {
        const [, affected] = await this.dataSource.query(
            `UPDATE orders SET payment_status = 'reembolsado', refunded_at = now(), refunded_by = $3, updated_at = now()
             WHERE tenant_id = $1 AND order_id = $2 AND payment_status = 'a_reembolsar'`,
            [tenantId, orderId, userId],
        );
        return affected > 0;
    }

    async markToRefund(tenantId: string, orderId: string, tx: SqlExecutor): Promise<boolean> {
        const [, affected] = await tx.query(
            `UPDATE orders SET payment_status = 'a_reembolsar', updated_at = now()
             WHERE tenant_id = $1 AND order_id = $2 AND payment_status = 'confirmado'`,
            [tenantId, orderId],
        );
        return affected > 0;
    }

    async confirmMercadoPago(tenantId: string, orderId: string, tx?: SqlExecutor): Promise<boolean> {
        // Mismo patron que confirmCash: no confirma una orden cancelada ni un pago ya resuelto.
        const [, affected] = await (tx ?? this.dataSource).query(
            `UPDATE orders SET payment_method = 'mercadopago', payment_status = 'confirmado',
                    payment_confirmed_at = now(), updated_at = now()
             WHERE tenant_id = $1 AND order_id = $2 AND payment_status = 'pendiente' AND status <> 'cancelada'`,
            [tenantId, orderId],
        );
        return affected > 0;
    }

    async markLateToRefund(tenantId: string, orderId: string, tx?: SqlExecutor): Promise<boolean> {
        // Pago aprobado sobre una orden ya cancelada: queda a reembolsar (D6).
        const [, affected] = await (tx ?? this.dataSource).query(
            `UPDATE orders SET payment_status = 'a_reembolsar', updated_at = now()
             WHERE tenant_id = $1 AND order_id = $2 AND payment_status = 'pendiente' AND status = 'cancelada'`,
            [tenantId, orderId],
        );
        return affected > 0;
    }
}
