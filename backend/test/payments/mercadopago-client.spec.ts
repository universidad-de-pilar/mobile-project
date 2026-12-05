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
});
