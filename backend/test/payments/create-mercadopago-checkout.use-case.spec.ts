import { CreateMercadoPagoCheckoutUseCase } from "src/payments/application/create-mercadopago-checkout.use-case";
import { CHECKOUT_EXPIRATION_MS } from "src/payments/domain/mercadopago-charge";
import { MercadoPagoClientError } from "src/payments/infraestructure/mercadopago-client";

describe("CreateMercadoPagoCheckoutUseCase", () => {
    const charges = { insert: jest.fn(), complete: jest.fn(), markFailed: jest.fn(), appendEvent: jest.fn() };
    const client = { createOrder: jest.fn() };
    const tokenProvider = { getAccessToken: jest.fn(), markDisconnected: jest.fn() };
    const useCase = new CreateMercadoPagoCheckoutUseCase(charges as any, client as any, tokenProvider as any);

    const store = { store_id: "s1", slug: "palermo" };
    const order = { order_id: "o1", order_number: 123, total: "1500.00" };
    const response = { id: "ORDTST1", status: "created", checkout_url: "https://mp/checkout", user_id: 123 };

    beforeEach(() => {
        jest.clearAllMocks();
        charges.insert.mockResolvedValue(undefined);
        charges.complete.mockResolvedValue(undefined);
        charges.markFailed.mockResolvedValue(undefined);
        charges.appendEvent.mockResolvedValue(undefined);
        tokenProvider.getAccessToken.mockResolvedValue("token");
        tokenProvider.markDisconnected.mockResolvedValue(undefined);
        client.createOrder.mockResolvedValue(response);
    });

    it("debe insertar el cobro antes de llamar a MP y completarlo con la respuesta", async () => {
        const result = await useCase.execute("t1", "local1", store, order);

        expect(result).toBe("https://mp/checkout");
        expect(charges.insert).toHaveBeenCalledWith(expect.objectContaining({
            tenant_id: "t1", order_id: "o1", store_id: "s1", type: "online",
        }));
        const chargeId = charges.insert.mock.calls[0][0].charge_id;
        expect(chargeId).toMatch(/^[0-9a-f-]{36}$/);

        expect(client.createOrder).toHaveBeenCalledWith(expect.objectContaining({
            type: "online",
            processing_mode: "manual",
            external_reference: "o1",
            total_amount: "1500.00",
            expiration_time: "PT30M",
            items: [{ title: "Pedido #123", unit_price: "1500.00", quantity: 1 }],
            config: {
                online: {
                    success_url: "http://localhost:8081/local1/palermo/done",
                    failure_url: "http://localhost:8081/local1/palermo/done",
                    pending_url: "http://localhost:8081/local1/palermo/done",
                    auto_return: "all",
                },
            },
        }), "token", chargeId);

        expect(charges.complete).toHaveBeenCalledWith(
            chargeId, "ORDTST1", "https://mp/checkout", expect.any(Date),
        );
        const expiresAt: Date = charges.complete.mock.calls[0][3];
        expect(Math.abs(expiresAt.getTime() - (Date.now() + CHECKOUT_EXPIRATION_MS))).toBeLessThan(5000);
        expect(charges.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
            charge_id: chargeId, event_type: "create", mp_status: "created", mp_payment_id: null,
        }));
        expect(charges.markFailed).not.toHaveBeenCalled();
    });

    it("debe enviar un unico item con el total para que coincida con total_amount (C4)", async () => {
        await useCase.execute("t1", "local1", store, order);

        const input = client.createOrder.mock.calls[0][0];
        expect(input.items).toHaveLength(1);
        expect(input.items[0].unit_price).toBe(input.total_amount);
    });

    it("debe cobrar en el unico item el total del pedido con envio incluido", async () => {
        const withShipping = { order_id: "o2", order_number: 124, total: "3500.00" };

        await useCase.execute("t1", "local1", store, withShipping);

        const input = client.createOrder.mock.calls[0][0];
        expect(input.total_amount).toBe("3500.00");
        expect(input.items).toEqual([{ title: "Pedido #124", unit_price: "3500.00", quantity: 1 }]);
    });

    it("debe marcar disconnected y fallido ante un 401 de Mercado Pago", async () => {
        client.createOrder.mockRejectedValue(new MercadoPagoClientError("invalid_credentials"));

        await expect(useCase.execute("t1", "local1", store, order)).resolves.toBeNull();

        expect(tokenProvider.markDisconnected).toHaveBeenCalledWith("t1");
        expect(charges.markFailed).toHaveBeenCalled();
        expect(charges.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
            event_type: "create", mp_response_json: { error: "invalid_credentials" }, mp_status: null,
        }));
    });

    it("debe loguear un 4xx de configuracion distinto de un error de red", async () => {
        client.createOrder.mockRejectedValue(new MercadoPagoClientError("configuration"));

        await expect(useCase.execute("t1", "local1", store, order)).resolves.toBeNull();

        expect(tokenProvider.markDisconnected).not.toHaveBeenCalled();
        expect(charges.markFailed).toHaveBeenCalled();
        expect(charges.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
            mp_response_json: { error: "configuration" },
        }));
    });

    it("debe marcar fallido sin charge completo si MP no esta disponible", async () => {
        client.createOrder.mockRejectedValue(new MercadoPagoClientError("unavailable"));

        await expect(useCase.execute("t1", "local1", store, order)).resolves.toBeNull();

        expect(charges.complete).not.toHaveBeenCalled();
        expect(charges.markFailed).toHaveBeenCalled();
        expect(charges.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
            mp_response_json: { error: "unavailable" },
        }));
    });

    it("debe marcar fallido si la respuesta de MP no trae id o checkout_url", async () => {
        client.createOrder.mockResolvedValue({ id: "ORDTST1", status: "created" });

        await expect(useCase.execute("t1", "local1", store, order)).resolves.toBeNull();

        expect(charges.complete).not.toHaveBeenCalled();
        expect(charges.markFailed).toHaveBeenCalled();
        expect(charges.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
            mp_response_json: { error: "unexpected" },
        }));
    });

    it("no debe llamar a MP si no se pudo insertar el cobro", async () => {
        charges.insert.mockRejectedValue(new Error("db"));

        await expect(useCase.execute("t1", "local1", store, order)).resolves.toBeNull();

        expect(client.createOrder).not.toHaveBeenCalled();
    });

    it("debe marcar fallido si el comercio no tiene conexion valida", async () => {
        tokenProvider.getAccessToken.mockRejectedValue(new Error("MP_DISCONNECTED"));

        await expect(useCase.execute("t1", "local1", store, order)).resolves.toBeNull();

        expect(client.createOrder).not.toHaveBeenCalled();
        expect(charges.markFailed).toHaveBeenCalled();
        expect(charges.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
            mp_response_json: { error: "not_connected" },
        }));
    });
});
