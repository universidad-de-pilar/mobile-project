import { ConflictException } from "@nestjs/common";
import type { OrderStatus } from "src/orders/domain/order-status";

export const PAYMENT_METHODS = ["cash", "mercadopago"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ["pendiente", "confirmado", "a_reembolsar", "reembolsado"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

const TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
    pendiente: ["confirmado"],
    confirmado: ["a_reembolsar"],
    a_reembolsar: ["reembolsado"],
    reembolsado: [],
};

// NULL = orden anterior a la funcionalidad: no tiene ninguna transicion.
export const allowedPaymentTransitions = (from: PaymentStatus | null): PaymentStatus[] => (from === null ? [] : TRANSITIONS[from]);

// D6: un pago aprobado sobre una orden cancelada no se confirma, queda a reembolsar.
// TRANSITIONS no cambia: la regla condicionada al estado de la orden vive aca (P10/E3-6).
export const mercadopagoPaymentTransition = (orderStatus: OrderStatus, approved: boolean): PaymentStatus | null => {
    if (!approved) return null;
    return orderStatus === "cancelada" ? "a_reembolsar" : "confirmado";
};

export const invalidPaymentTransition = (from: PaymentStatus | null, to: PaymentStatus) =>
    new ConflictException({
        statusCode: 409,
        message: "Transición de estado de pago no permitida",
        error: "Conflict",
        code: "INVALID_PAYMENT_TRANSITION",
        details: { from, to },
    });

export const assertPaymentTransition = (from: PaymentStatus | null, to: PaymentStatus): void => {
    if (!allowedPaymentTransitions(from).includes(to)) throw invalidPaymentTransition(from, to);
};

const METHOD_LABELS: Record<PaymentMethod, string> = {
    cash: "Efectivo",
    mercadopago: "Mercado Pago",
};

export const paymentMethodLabel = (method: PaymentMethod): string => METHOD_LABELS[method];
