import type { PaymentMethod } from "./payment-status";

export type MercadoPagoConnection = "none" | "connected" | "disconnected";

export interface PaymentMethodsConfig {
    cash_enabled: boolean;
    mercadopago_enabled: boolean;
    mp_connection: MercadoPagoConnection;
    mp_nickname: string | null;
    mp_site_id: string | null;
    // El secreto del webhook habilita la firma de las notificaciones (E3-1).
    mp_webhook_secret_loaded: boolean;
}

// Cuenta de Mercado Pago a la que quedo conectado el comercio; solo datos no sensibles.
export interface MercadoPagoAccountSummary {
    nickname: string | null;
    site_id: string | null;
}

export interface PaymentMethodsResponse {
    cash: { active: boolean };
    mercadopago: {
        active: boolean;
        connection: MercadoPagoConnection;
        account: MercadoPagoAccountSummary | null;
        // No sensible: solo indica si hay secreto guardado, nunca su valor.
        webhook_secret_loaded: boolean;
        webhook_url: string;
    };
}

export const toPaymentMethodsResponse = (config: PaymentMethodsConfig, webhookUrl: string): PaymentMethodsResponse => ({
    cash: { active: config.cash_enabled },
    mercadopago: {
        active: config.mercadopago_enabled,
        connection: config.mp_connection,
        // Sin fila de conexion no hay cuenta que mostrar; nunca se exponen tokens ni secretos.
        account: config.mp_connection === "none"
            ? null
            : { nickname: config.mp_nickname, site_id: config.mp_site_id },
        webhook_secret_loaded: config.mp_webhook_secret_loaded,
        webhook_url: webhookUrl,
    },
});

// Mercado Pago se ofrece solo si esta activo, conectado y con secreto de webhook cargado (E3-1/P3).
export const offeredPaymentMethods = (config: PaymentMethodsConfig): PaymentMethod[] => [
    ...(config.cash_enabled ? ["cash" as const] : []),
    ...(config.mercadopago_enabled && config.mp_connection === "connected" && config.mp_webhook_secret_loaded
        ? ["mercadopago" as const]
        : []),
];
