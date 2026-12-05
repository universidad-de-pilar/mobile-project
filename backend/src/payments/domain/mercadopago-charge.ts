export const MERCADOPAGO_CHARGE_STATUSES = ["pendiente", "pagado", "cancelado", "vencido", "fallido"] as const;
export type MercadoPagoChargeStatus = (typeof MERCADOPAGO_CHARGE_STATUSES)[number];

export const MERCADOPAGO_CHARGE_TYPES = ["online", "qr"] as const;
export type MercadoPagoChargeType = (typeof MERCADOPAGO_CHARGE_TYPES)[number];

export const MERCADOPAGO_CHARGE_EVENT_TYPES = ["create", "webhook", "status_poll", "cancel"] as const;
export type MercadoPagoChargeEventType = (typeof MERCADOPAGO_CHARGE_EVENT_TYPES)[number];

// El checkout de Mercado Pago vence a los 30 minutos (D6); la UI lee este vencimiento local.
export const CHECKOUT_EXPIRATION_MS = 30 * 60 * 1000;

// El GET publico no re-consulta Mercado Pago dentro de este intervalo (E3-3/E3-8).
export const RE_CONSULT_COOLDOWN_MS = 5000;

// processed significa que el pago se proceso (acredito); el resto de los estados no confirma la orden.
export const isMercadoPagoApproved = (status: string | null): boolean => status === "processed";

// Estado del cobro local a partir de la orden de Mercado Pago; null deja el cobro como estaba.
export const mpStatusToCharge = (status: string | null, statusDetail: string | null): MercadoPagoChargeStatus | null => {
    switch (status) {
        case "processed":
            return "pagado";
        case "canceled":
            return statusDetail === "expired" ? "vencido" : "cancelado";
        case "expired":
            return "vencido";
        case "failed":
            return statusDetail === "expired" ? "vencido" : "fallido";
        default:
            // created, processing y action_required siguen pendientes; refunded y charged_back no son de esta entrega.
            return null;
    }
};
