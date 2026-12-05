import type { PaymentMethod } from "./payment-status";

export type MercadoPagoConnection = "none" | "connected" | "disconnected";

export interface PaymentMethodsConfig {
    cash_enabled: boolean;
    mercadopago_enabled: boolean;
    mp_connection: MercadoPagoConnection;
    mp_nickname: string | null;
    mp_site_id: string | null;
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
    };
}

export const toPaymentMethodsResponse = (config: PaymentMethodsConfig): PaymentMethodsResponse => ({
    cash: { active: config.cash_enabled },
    mercadopago: {
        active: config.mercadopago_enabled,
        connection: config.mp_connection,
        // Sin fila de conexion no hay cuenta que mostrar; nunca se exponen tokens ni secretos.
        account: config.mp_connection === "none"
            ? null
            : { nickname: config.mp_nickname, site_id: config.mp_site_id },
    },
});

// Mercado Pago se ofrece solo si esta activo y conectado: desconectado sigue en la configuracion pero no al cliente.
export const offeredPaymentMethods = (config: PaymentMethodsConfig): PaymentMethod[] => [
    ...(config.cash_enabled ? ["cash" as const] : []),
    ...(config.mercadopago_enabled && config.mp_connection === "connected" ? ["mercadopago" as const] : []),
];
