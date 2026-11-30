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
        const rows = await this.dataSource.query("SELECT cash_enabled, mercadopago_enabled FROM tenants WHERE tenant_id = $1", [tenantId]);
        return rows[0];
    }

    async updateCash(tenantId: string, cash: boolean): Promise<PaymentMethodsConfig> {
        const rows = await this.dataSource.query(
            `UPDATE tenants SET cash_enabled = $2 WHERE tenant_id = $1
             RETURNING cash_enabled, mercadopago_enabled`,
            [tenantId, cash],
        );
        return rows[0];
    }

    findOrderPayment(tenantId: string, orderId: string, tx?: SqlExecutor): Promise<OrderPaymentState | null> {
        // Con transaccion se bloquea la fila: un cobro concurrente espera y su WHERE la descarta.
        const lock = tx ? ' FOR UPDATE' : '';
        return (tx ?? this.dataSource)
            .query(
                `SELECT store_id, payment_method, payment_status FROM orders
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
}
