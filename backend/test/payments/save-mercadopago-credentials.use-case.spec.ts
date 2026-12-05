import { BadGatewayException, BadRequestException, ConflictException, ServiceUnavailableException } from "@nestjs/common";
import { SaveMercadoPagoCredentialsUseCase } from "src/payments/application/save-mercadopago-credentials.use-case";
import { decryptToken } from "src/payments/domain/token-cipher";
import { MercadoPagoClientError } from "src/payments/infraestructure/mercadopago-client";

const TOKENS_KEY = Buffer.alloc(32, 5);
const originalEnv = { ...process.env };

const repository = {
    findTenantByMpUserId: jest.fn(),
    upsertConnection: jest.fn(),
    setMercadoPagoEnabled: jest.fn(),
};
const paymentRepository = { getConfig: jest.fn() };
const client = { validateAccessToken: jest.fn() };
const tx = { query: jest.fn() };
const unitOfWork = { run: jest.fn((work: (tx: unknown) => Promise<unknown>) => work(tx)) };
const useCase = new SaveMercadoPagoCredentialsUseCase(client as any, repository as any, paymentRepository as any, unitOfWork as any);

const configure = () => {
    process.env.MP_TOKENS_KEY = TOKENS_KEY.toString("base64");
};

const account = { user_id: "123", nickname: "MP-TIENDA", site_id: "MLA" };

const expectCode = async (promise: Promise<unknown>, type: any, code: string) => {
    const error: any = await promise.catch((e) => e);
    expect(error).toBeInstanceOf(type);
    expect(error.getResponse()).toMatchObject({ code });
    return error;
};

describe("SaveMercadoPagoCredentialsUseCase", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        configure();
        repository.findTenantByMpUserId.mockResolvedValue(null);
        repository.upsertConnection.mockResolvedValue(undefined);
        repository.setMercadoPagoEnabled.mockResolvedValue(undefined);
        paymentRepository.getConfig.mockResolvedValue({
            cash_enabled: true,
            mercadopago_enabled: true,
            mp_connection: "connected",
            mp_nickname: "MP-TIENDA",
            mp_site_id: "MLA",
            mp_webhook_secret_loaded: true,
        });
        client.validateAccessToken.mockResolvedValue(account);
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    it("debe fallar con 503 sin MP_TOKENS_KEY sin llamar a Mercado Pago", async () => {
        delete process.env.MP_TOKENS_KEY;

        await expectCode(
            useCase.execute("t1", "u1", { access_token: "token" }),
            ServiceUnavailableException,
            "MERCADOPAGO_NOT_CONFIGURED",
        );
        expect(client.validateAccessToken).not.toHaveBeenCalled();
        expect(repository.upsertConnection).not.toHaveBeenCalled();
    });

    it("debe validar el token, guardarlo cifrado y activar Mercado Pago", async () => {
        const result = await useCase.execute("t1", "u1", { access_token: "token" });

        expect(client.validateAccessToken).toHaveBeenCalledWith("token");
        expect(unitOfWork.run).toHaveBeenCalledTimes(1);
        expect(repository.upsertConnection.mock.calls[0][0]).toBe(tx);
        const connection = repository.upsertConnection.mock.calls[0][1];
        expect(connection).toMatchObject({
            tenant_id: "t1",
            mp_user_id: "123",
            mp_nickname: "MP-TIENDA",
            mp_site_id: "MLA",
            connected_by: "u1",
            webhook_secret_enc: null,
        });
        expect(connection.access_token_enc).not.toContain("token");
        expect(decryptToken(connection.access_token_enc, TOKENS_KEY)).toBe("token");
        expect(repository.setMercadoPagoEnabled).toHaveBeenCalledWith(tx, "t1", true);
        expect(result.mercadopago).toEqual({
            active: true,
            connection: "connected",
            account: { nickname: "MP-TIENDA", site_id: "MLA" },
            webhook_secret_loaded: true,
            webhook_url: expect.stringMatching(/\/webhooks\/mercadopago$/),
        });
    });

    it("debe cifrar el webhook_secret cuando viene", async () => {
        await useCase.execute("t1", "u1", { access_token: "token", webhook_secret: "secreto" });

        const connection = repository.upsertConnection.mock.calls[0][1];
        expect(connection.webhook_secret_enc).not.toContain("secreto");
        expect(decryptToken(connection.webhook_secret_enc, TOKENS_KEY)).toBe("secreto");
    });

    it("debe responder 400 MP_INVALID_CREDENTIALS sin persistir si MP rechaza el token", async () => {
        client.validateAccessToken.mockRejectedValue(new MercadoPagoClientError("invalid_credentials"));

        await expectCode(useCase.execute("t1", "u1", { access_token: "token" }), BadRequestException, "MP_INVALID_CREDENTIALS");
        expect(unitOfWork.run).not.toHaveBeenCalled();
        expect(repository.upsertConnection).not.toHaveBeenCalled();
    });

    it("debe responder 502 MERCADOPAGO_UNAVAILABLE sin persistir si MP no responde", async () => {
        client.validateAccessToken.mockRejectedValue(new MercadoPagoClientError("unavailable"));

        await expectCode(useCase.execute("t1", "u1", { access_token: "token" }), BadGatewayException, "MERCADOPAGO_UNAVAILABLE");
        expect(unitOfWork.run).not.toHaveBeenCalled();
    });

    it("debe rechazar con 409 una cuenta ya vinculada a otro comercio", async () => {
        repository.findTenantByMpUserId.mockResolvedValue("t2");

        await expectCode(useCase.execute("t1", "u1", { access_token: "token" }), ConflictException, "MP_ACCOUNT_ALREADY_LINKED");
        expect(unitOfWork.run).not.toHaveBeenCalled();
    });

    it("debe traducir la unique de mp_user_id a 409", async () => {
        repository.upsertConnection.mockRejectedValue({ code: "23505" });

        await expectCode(useCase.execute("t1", "u1", { access_token: "token" }), ConflictException, "MP_ACCOUNT_ALREADY_LINKED");
    });

    it("debe permitir recargar credenciales de la misma cuenta del mismo comercio", async () => {
        repository.findTenantByMpUserId.mockResolvedValue("t1");

        await expect(useCase.execute("t1", "u1", { access_token: "token-nuevo" })).resolves.toMatchObject({
            mercadopago: { connection: "connected" },
        });
        expect(repository.upsertConnection).toHaveBeenCalledTimes(1);
        expect(repository.setMercadoPagoEnabled).toHaveBeenCalledWith(tx, "t1", true);
    });

    it("un re-PUT con otra cuenta libre reemplaza mp_user_id, nickname y el token cifrado", async () => {
        await useCase.execute("t1", "u1", { access_token: "token-uno" });
        client.validateAccessToken.mockResolvedValue({ user_id: "456", nickname: "OTRA-CUENTA", site_id: "MLB" });

        await useCase.execute("t1", "u1", { access_token: "token-dos" });

        const [, connection] = repository.upsertConnection.mock.calls[1];
        expect(connection).toMatchObject({
            tenant_id: "t1",
            mp_user_id: "456",
            mp_nickname: "OTRA-CUENTA",
            mp_site_id: "MLB",
            connected_by: "u1",
        });
        expect(decryptToken(connection.access_token_enc, TOKENS_KEY)).toBe("token-dos");
        expect(repository.setMercadoPagoEnabled).toHaveBeenLastCalledWith(tx, "t1", true);
    });

    it("un re-PUT sin webhook_secret pasa null para que la base conserve el secreto existente (PP9)", async () => {
        await useCase.execute("t1", "u1", { access_token: "token" });

        const connection = repository.upsertConnection.mock.calls[0][1];
        expect(connection.webhook_secret_enc).toBeNull();
    });
});
