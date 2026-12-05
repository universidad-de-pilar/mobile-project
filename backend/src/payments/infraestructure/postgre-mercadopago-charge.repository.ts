import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import type { MercadoPagoChargeStatus } from "../domain/mercadopago-charge";
import type {
    IMercadoPagoChargeRepository,
    MercadoPagoCharge,
    NewMercadoPagoCharge,
    NewMercadoPagoChargeEvent,
} from "../domain/mercadopago-charge.repository";

const CHARGE_COLUMNS =
    "charge_id, tenant_id, order_id, store_id, type, mp_order_id, checkout_url, status, expires_at, last_checked_at, created_at, updated_at";

@Injectable()
export class PostgreMercadoPagoChargeRepository implements IMercadoPagoChargeRepository {
    constructor(
        @InjectDataSource()
        private readonly dataSource: DataSource,
    ) {}

    async insert(charge: NewMercadoPagoCharge): Promise<void> {
        // El alta ocurre antes de llamar a MP: mp_order_id, checkout_url y expires_at quedan NULL.
        await this.dataSource.query(
            `INSERT INTO mercadopago_charges (charge_id, tenant_id, order_id, store_id, type, status)
             VALUES ($1, $2, $3, $4, $5, 'pendiente')`,
            [charge.charge_id, charge.tenant_id, charge.order_id, charge.store_id, charge.type],
        );
    }

    async complete(chargeId: string, mpOrderId: string, checkoutUrl: string, expiresAt: Date): Promise<void> {
        await this.dataSource.query(
            `UPDATE mercadopago_charges
             SET mp_order_id = $2, checkout_url = $3, expires_at = $4, status = 'pendiente', updated_at = now()
             WHERE charge_id = $1`,
            [chargeId, mpOrderId, checkoutUrl, expiresAt],
        );
    }

    async markFailed(chargeId: string): Promise<void> {
        // Un cobro ya pagado no vuelve atras por un fallo tardio del alta (D5).
        await this.dataSource.query(
            "UPDATE mercadopago_charges SET status = 'fallido', updated_at = now() WHERE charge_id = $1 AND status <> 'pagado'",
            [chargeId],
        );
    }

    async updateStatus(chargeId: string, status: MercadoPagoChargeStatus): Promise<boolean> {
        // 'pagado' es terminal: una respuesta atrasada no debe pisar un pago ya acreditado (D5).
        const [, affected] = await this.dataSource.query(
            "UPDATE mercadopago_charges SET status = $2, updated_at = now() WHERE charge_id = $1 AND status <> 'pagado'",
            [chargeId, status],
        );
        return affected > 0;
    }

    async tryClaimReConsult(chargeId: string, cooldownMs: number): Promise<boolean> {
        // UPDATE condicional atomico: dos requests concurrentes no re-consultan MP a la vez (D2).
        const [, affected] = await this.dataSource.query(
            `UPDATE mercadopago_charges SET last_checked_at = now()
             WHERE charge_id = $1
               AND (last_checked_at IS NULL OR last_checked_at < now() - ($2::int * interval '1 millisecond'))
             RETURNING charge_id`,
            [chargeId, cooldownMs],
        );
        return affected > 0;
    }

    async findByMpOrderId(mpOrderId: string): Promise<MercadoPagoCharge | null> {
        const rows = await this.dataSource.query(
            `SELECT ${CHARGE_COLUMNS} FROM mercadopago_charges WHERE lower(mp_order_id) = lower($1) LIMIT 1`,
            [mpOrderId],
        );
        return rows[0] ?? null;
    }

    async findByOrderId(orderId: string): Promise<MercadoPagoCharge | null> {
        const rows = await this.dataSource.query(
            `SELECT ${CHARGE_COLUMNS} FROM mercadopago_charges
             WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
            [orderId],
        );
        return rows[0] ?? null;
    }

    async appendEvent(event: NewMercadoPagoChargeEvent): Promise<void> {
        await this.dataSource.query(
            `INSERT INTO mercadopago_charge_events
                 (charge_id, event_type, mp_status, mp_status_detail, mp_payment_id, mp_response_json)
             VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
            [
                event.charge_id, event.event_type, event.mp_status, event.mp_status_detail, event.mp_payment_id,
                JSON.stringify(event.mp_response_json),
            ],
        );
    }
}
