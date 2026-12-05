import { MercadoPagoClient, MercadoPagoClientError } from "src/payments/infraestructure/mercadopago-client";

const originalFetch = global.fetch;

const response = (status: number, body: unknown) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
});

const fetchMock = jest.fn();

describe("MercadoPagoClient", () => {
    const client = new MercadoPagoClient();

    beforeEach(() => {
        jest.clearAllMocks();
        global.fetch = fetchMock as unknown as typeof fetch;
    });

    afterAll(() => {
        global.fetch = originalFetch;
    });

    it("debe validar el token contra users/me con el header Bearer", async () => {
        fetchMock.mockResolvedValue(response(200, { id: 123, nickname: "MP-TIENDA", site_id: "MLA" }));

        await expect(client.validateAccessToken("APP_USR-token")).resolves.toEqual({
            user_id: "123",
            nickname: "MP-TIENDA",
            site_id: "MLA",
        });

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://api.mercadopago.com/users/me");
        expect(init.headers).toEqual({ Authorization: "Bearer APP_USR-token" });
    });

    it("debe normalizar el id numerico y aceptar nickname y site_id ausentes", async () => {
        fetchMock.mockResolvedValue(response(200, { id: 987654321 }));

        await expect(client.validateAccessToken("token")).resolves.toEqual({
            user_id: "987654321",
            nickname: null,
            site_id: null,
        });
    });

    it.each([400, 401, 403, 404, 422])("debe tratar HTTP %p como credenciales invalidas", async (status) => {
        fetchMock.mockResolvedValue(response(status, {}));

        const error: any = await client.validateAccessToken("token").catch((e) => e);

        expect(error).toBeInstanceOf(MercadoPagoClientError);
        expect(error.kind).toBe("invalid_credentials");
    });

    it.each([429, 500, 503])("debe tratar HTTP %p como Mercado Pago no disponible", async (status) => {
        fetchMock.mockResolvedValue(response(status, {}));

        const error: any = await client.validateAccessToken("token").catch((e) => e);

        expect(error).toBeInstanceOf(MercadoPagoClientError);
        expect(error.kind).toBe("unavailable");
    });

    it("debe tratar un error de red como no disponible", async () => {
        fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));

        const error: any = await client.validateAccessToken("token").catch((e) => e);

        expect(error).toBeInstanceOf(MercadoPagoClientError);
        expect(error.kind).toBe("unavailable");
    });

    it("debe rechazar una respuesta sin id", async () => {
        fetchMock.mockResolvedValue(response(200, { nickname: "sin-id" }));

        const error: any = await client.validateAccessToken("token").catch((e) => e);

        expect(error).toBeInstanceOf(MercadoPagoClientError);
        expect(error.kind).toBe("unavailable");
    });

    it("no debe incluir el token en el mensaje de error", async () => {
        fetchMock.mockResolvedValue(response(500, {}));

        const error: any = await client.validateAccessToken("APP_USR-secret-token").catch((e) => e);

        expect(error.message).not.toContain("APP_USR-secret-token");
    });

    describe("createOrder", () => {
        const input: any = {
            type: "online",
            total_amount: "100.00",
            external_reference: "order-1",
        };

        it("debe crear la orden con Bearer y X-Idempotency-Key", async () => {
            fetchMock.mockResolvedValue(response(201, { id: "ORDTST1", status: "created", checkout_url: "https://mp/checkout" }));

            await expect(client.createOrder(input, "APP_USR-token", "charge-1")).resolves.toMatchObject({
                id: "ORDTST1",
                status: "created",
                checkout_url: "https://mp/checkout",
            });

            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toBe("https://api.mercadopago.com/v1/orders");
            expect(init.method).toBe("POST");
            expect(init.headers).toMatchObject({
                Authorization: "Bearer APP_USR-token",
                "Content-Type": "application/json",
                "X-Idempotency-Key": "charge-1",
            });
            expect(JSON.parse(init.body)).toEqual(input);
        });

        it.each([
            [401, "invalid_credentials"],
            [400, "configuration"],
            [422, "configuration"],
            [429, "unavailable"],
            [500, "unavailable"],
        ])("debe mapear HTTP %p al error %s", async (status, kind) => {
            fetchMock.mockResolvedValue(response(status, {}));

            const error: any = await client.createOrder(input, "token", "charge-1").catch((e) => e);

            expect(error).toBeInstanceOf(MercadoPagoClientError);
            expect(error.kind).toBe(kind);
        });

        it("debe tratar un error de red como no disponible", async () => {
            fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));

            const error: any = await client.createOrder(input, "token", "charge-1").catch((e) => e);

            expect(error.kind).toBe("unavailable");
        });
    });

    describe("getOrder", () => {
        it("debe re-consultar la orden por id sin pasarlo a minusculas", async () => {
            fetchMock.mockResolvedValue(response(200, { id: "ORDTST1", status: "processed" }));

            await expect(client.getOrder("ORDTST1", "token")).resolves.toMatchObject({ status: "processed" });

            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toBe("https://api.mercadopago.com/v1/orders/ORDTST1");
            expect(init.method).toBe("GET");
            expect(init.headers).toEqual({ Authorization: "Bearer token" });
        });

        it("debe mapear un 401 a credenciales invalidas", async () => {
            fetchMock.mockResolvedValue(response(401, {}));

            const error: any = await client.getOrder("ORDTST1", "token").catch((e) => e);

            expect(error.kind).toBe("invalid_credentials");
        });
    });

    describe("cancelOrder", () => {
        it("debe cancelar con POST y X-Idempotency-Key", async () => {
            fetchMock.mockResolvedValue(response(200, { id: "ORDTST1", status: "canceled" }));

            await expect(client.cancelOrder("ORDTST1", "token", "cancel-1")).resolves.toMatchObject({ status: "canceled" });

            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toBe("https://api.mercadopago.com/v1/orders/ORDTST1/cancel");
            expect(init.method).toBe("POST");
            expect(init.headers).toMatchObject({ Authorization: "Bearer token", "X-Idempotency-Key": "cancel-1" });
        });
    });
});
