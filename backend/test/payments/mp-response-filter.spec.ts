import { filterMercadoPagoResponse } from "src/payments/domain/mp-response-filter";

describe("Filtro del JSON de Mercado Pago", () => {
    const payload = {
        id: "ORDTST1",
        status: "processed",
        status_detail: "accredited",
        external_reference: "order-1",
        total_amount: "1500.00",
        total_paid_amount: "1500.00",
        currency: "ARS",
        country_code: "AR",
        expiration_time: "PT30M",
        user_id: 123456,
        live_mode: false,
        application_id: "app-1",
        processing_mode: "manual",
        date_created: "2026-12-05T10:00:00.000Z",
        payer: { id: 1, email: "cliente@example.com", identification: { number: "12345678" } },
        client_token: "jwt-secreto",
        items: [{ title: "Pedido #1", unit_price: "1500.00", quantity: 1 }],
        config: { online: { success_url: "https://x" } },
        additional_info: { payer: { phone: "123" } },
        metadata: { interno: true },
        transactions: {
            payments: [{
                id: "PAY1",
                status: "approved",
                status_detail: "accredited",
                payment_method_id: "master",
                transaction_amount: "1500.00",
                date_created: "2026-12-05T10:00:00.000Z",
                card: { last_four: "0604" },
                payer: { email: "cliente@example.com" },
            }],
        },
    };

    it("debe conservar solo las claves de la lista blanca", () => {
        const { json, mp_status, mp_status_detail, mp_payment_id } = filterMercadoPagoResponse(payload);

        expect(json).toEqual({
            id: "ORDTST1",
            status: "processed",
            status_detail: "accredited",
            external_reference: "order-1",
            total_amount: "1500.00",
            total_paid_amount: "1500.00",
            currency: "ARS",
            country_code: "AR",
            expiration_time: "PT30M",
            user_id: 123456,
            live_mode: false,
            application_id: "app-1",
            processing_mode: "manual",
            date_created: "2026-12-05T10:00:00.000Z",
            transactions: {
                payments: [{
                    id: "PAY1",
                    status: "approved",
                    status_detail: "accredited",
                    payment_method_id: "master",
                    transaction_amount: "1500.00",
                    date_created: "2026-12-05T10:00:00.000Z",
                }],
            },
        });
        expect(mp_status).toBe("processed");
        expect(mp_status_detail).toBe("accredited");
        expect(mp_payment_id).toBe("PAY1");
    });

    it("no debe filtrar payer, email, tarjeta, client_token ni campos desconocidos", () => {
        const serialized = JSON.stringify(filterMercadoPagoResponse(payload).json);

        for (const forbidden of ["payer", "cliente@example.com", "client_token", "jwt-secreto", "card", "last_four", "additional_info", "metadata"]) {
            expect(serialized).not.toContain(forbidden);
        }
    });

    it("debe tolerar un payload vacio o que no es objeto", () => {
        expect(filterMercadoPagoResponse(null)).toEqual({
            json: {}, mp_status: null, mp_status_detail: null, mp_payment_id: null,
        });
        expect(filterMercadoPagoResponse("texto")).toEqual({
            json: {}, mp_status: null, mp_status_detail: null, mp_payment_id: null,
        });
    });

    it("debe conservar transactions vacio si no hay pagos", () => {
        const { json, mp_payment_id } = filterMercadoPagoResponse({ id: "ORD1", transactions: { payments: [] } });

        expect(json).toEqual({ id: "ORD1", transactions: { payments: [] } });
        expect(mp_payment_id).toBeNull();
    });
});
