import type { MercadoPagoChargeEventType, MercadoPagoChargeStatus, MercadoPagoChargeType } from "./mercadopago-charge";

export const MERCADOPAGO_CHARGE_REPOSITORY = Symbol("MERCADOPAGO_CHARGE_REPOSITORY");

export interface MercadoPagoCharge {
    charge_id: string;
    tenant_id: string;
    order_id: string;
    store_id: string;
    type: MercadoPagoChargeType;
    // NULL mientras Mercado Pago no devolvio la orden (el alta inserta el cobro antes de llamar).
    mp_order_id: string | null;
    checkout_url: string | null;
    status: MercadoPagoChargeStatus;
    expires_at: Date | null;
    last_checked_at: Date | null;
    created_at: Date;
    updated_at: Date;
}

export interface NewMercadoPagoCharge {
    charge_id: string;
    tenant_id: string;
    order_id: string;
    store_id: string;
    type: MercadoPagoChargeType;
}

export interface NewMercadoPagoChargeEvent {
    charge_id: string;
    event_type: MercadoPagoChargeEventType;
    mp_status: string | null;
    mp_status_detail: string | null;
    mp_payment_id: string | null;
    // Respuesta filtrada con lista blanca; nunca contiene payer, email, tarjeta ni identificacion.
    mp_response_json: Record<string, unknown>;
}

// mercadopago_charges es append-only en eventos: cada respuesta de MP deja su fila de auditoria.
export interface IMercadoPagoChargeRepository {
    insert(charge: NewMercadoPagoCharge): Promise<void>;
    complete(chargeId: string, mpOrderId: string, checkoutUrl: string, expiresAt: Date): Promise<void>;
    markFailed(chargeId: string): Promise<void>;
    updateStatus(chargeId: string, status: MercadoPagoChargeStatus): Promise<boolean>;
    // Claim atomico del cooldown: true solo si esta request gano y debe re-consultar a MP (D2).
    tryClaimReConsult(chargeId: string, cooldownMs: number): Promise<boolean>;
    // Busqueda case-insensitive: el id de MP viaja en mayusculas y el webhook lo trae del query.
    findByMpOrderId(mpOrderId: string): Promise<MercadoPagoCharge | null>;
    findByOrderId(orderId: string): Promise<MercadoPagoCharge | null>;
    appendEvent(event: NewMercadoPagoChargeEvent): Promise<void>;
}
