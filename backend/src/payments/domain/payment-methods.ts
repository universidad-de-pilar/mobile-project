import type { PaymentMethod } from "./payment-status";

export interface PaymentMethodsConfig {
    cash_enabled: boolean;
    mercadopago_enabled: boolean;
}

export interface PaymentMethodsResponse {
    cash: { active: boolean };
    // En la entrega 1 nunca hay conexion con Mercado Pago.
    mercadopago: { active: boolean; connection: "none" };
}

export const toPaymentMethodsResponse = (config: PaymentMethodsConfig): PaymentMethodsResponse => ({
    cash: { active: config.cash_enabled },
    mercadopago: { active: config.mercadopago_enabled, connection: "none" },
});

// Mercado Pago se ofrece solo si esta activo y conectado; en la entrega 1 la conexion no existe.
export const offeredPaymentMethods = (config: PaymentMethodsConfig): PaymentMethod[] => [...(config.cash_enabled ? ["cash" as const] : [])];
