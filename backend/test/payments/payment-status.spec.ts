import {
    allowedPaymentTransitions,
    assertPaymentTransition,
    invalidPaymentTransition,
    mercadopagoPaymentTransition,
    PAYMENT_METHODS,
    paymentMethodLabel,
} from "src/payments/domain/payment-status";

describe("Estado del pago", () => {
    it("debe permitir solo las transiciones del contrato", () => {
        expect(allowedPaymentTransitions("pendiente")).toEqual(["confirmado"]);
        expect(allowedPaymentTransitions("confirmado")).toEqual(["a_reembolsar"]);
        expect(allowedPaymentTransitions("a_reembolsar")).toEqual(["reembolsado"]);
        expect(allowedPaymentTransitions("reembolsado")).toEqual([]);
    });

    it("debe dejar sin transiciones una orden con pago NULL", () => {
        expect(allowedPaymentTransitions(null)).toEqual([]);
        expect(() => assertPaymentTransition(null, "confirmado")).toThrow();
    });

    it("debe aceptar las transiciones validas", () => {
        expect(() => assertPaymentTransition("pendiente", "confirmado")).not.toThrow();
        expect(() => assertPaymentTransition("confirmado", "a_reembolsar")).not.toThrow();
        expect(() => assertPaymentTransition("a_reembolsar", "reembolsado")).not.toThrow();
    });

    it("debe fallar con 409 INVALID_PAYMENT_TRANSITION y el detalle from/to", () => {
        const error: any = (() => {
            try {
                assertPaymentTransition("pendiente", "reembolsado");
            } catch (e) {
                return e;
            }
        })();

        expect(error.getResponse()).toEqual({
            statusCode: 409,
            message: "Transición de estado de pago no permitida",
            error: "Conflict",
            code: "INVALID_PAYMENT_TRANSITION",
            details: { from: "pendiente", to: "reembolsado" },
        });
    });

    it("debe rechazar repetir una transicion ya aplicada", () => {
        const error: any = invalidPaymentTransition("confirmado", "confirmado");

        expect(error.getResponse()).toMatchObject({
            code: "INVALID_PAYMENT_TRANSITION",
            details: { from: "confirmado", to: "confirmado" },
        });
    });

    describe("mercadopagoPaymentTransition", () => {
        it("debe confirmar un pago aprobado sobre una orden abierta", () => {
            expect(mercadopagoPaymentTransition("generada", true)).toBe("confirmado");
            expect(mercadopagoPaymentTransition("en_preparacion", true)).toBe("confirmado");
        });

        it("debe pasar a a_reembolsar un pago aprobado sobre una orden cancelada (D6)", () => {
            expect(mercadopagoPaymentTransition("cancelada", true)).toBe("a_reembolsar");
        });

        it("no debe cambiar el pago cuando MP no aprobo", () => {
            expect(mercadopagoPaymentTransition("generada", false)).toBeNull();
            expect(mercadopagoPaymentTransition("cancelada", false)).toBeNull();
        });

        it("no debe tocar la matriz general de transiciones", () => {
            expect(allowedPaymentTransitions("pendiente")).toEqual(["confirmado"]);
        });
    });

    it("debe nombrar los medios como los muestra la interfaz", () => {
        expect(PAYMENT_METHODS).toEqual(["cash", "mercadopago"]);
        expect(paymentMethodLabel("cash")).toBe("Efectivo");
        expect(paymentMethodLabel("mercadopago")).toBe("Mercado Pago");
    });
});
