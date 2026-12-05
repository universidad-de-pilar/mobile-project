import { ConflictException, ServiceUnavailableException } from "@nestjs/common";
import { MercadoPagoTokenProvider } from "src/payments/infraestructure/mercadopago-token-provider";
import { encryptToken } from "src/payments/domain/token-cipher";

const TOKENS_KEY = Buffer.alloc(32, 9);
const originalEnv = { ...process.env };

const repository = {
    findConnection: jest.fn(),
    markDisconnected: jest.fn(),
};
const tx = { query: jest.fn() };
const unitOfWork = { run: jest.fn((work: (tx: unknown) => Promise<unknown>) => work(tx)) };
const provider = new MercadoPagoTokenProvider(repository as any, unitOfWork as any);

const connection = (overrides: Record<string, unknown> = {}) => ({
    tenant_id: "t1",
    mp_user_id: "123",
    access_token_enc: encryptToken("access-old", TOKENS_KEY),
    webhook_secret_enc: null,
    mp_nickname: "MP-TIENDA",
    mp_site_id: "MLA",
    status: "connected",
    ...overrides,
});

const expectCode = async (promise: Promise<unknown>, type: any, code: string) => {
    const error: any = await promise.catch((e) => e);
    expect(error).toBeInstanceOf(type);
    expect(error.getResponse()).toMatchObject({ code });
    return error;
};

describe("MercadoPagoTokenProvider", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.MP_TOKENS_KEY = TOKENS_KEY.toString("base64");
        repository.findConnection.mockResolvedValue(connection());
        repository.markDisconnected.mockResolvedValue(undefined);
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    it("debe descifrar y devolver el access token si la conexion esta conectada", async () => {
        await expect(provider.getAccessToken("t1")).resolves.toBe("access-old");

        expect(repository.findConnection).toHaveBeenCalledWith("t1");
    });

    it("debe fallar con 503 sin MP_TOKENS_KEY", async () => {
        delete process.env.MP_TOKENS_KEY;

        await expectCode(provider.getAccessToken("t1"), ServiceUnavailableException, "MERCADOPAGO_NOT_CONFIGURED");
        expect(repository.findConnection).not.toHaveBeenCalled();
    });

    it("debe fallar con MERCADOPAGO_NOT_CONNECTED si no hay fila", async () => {
        repository.findConnection.mockResolvedValue(null);

        await expectCode(provider.getAccessToken("t1"), ConflictException, "MERCADOPAGO_NOT_CONNECTED");
    });

    it("debe fallar con MP_DISCONNECTED si la conexion esta desconectada", async () => {
        repository.findConnection.mockResolvedValue(connection({ status: "disconnected" }));

        await expectCode(provider.getAccessToken("t1"), ConflictException, "MP_DISCONNECTED");
    });

    it("debe persistir el estado desconectado en una transaccion", async () => {
        await provider.markDisconnected("t1");

        expect(unitOfWork.run).toHaveBeenCalledTimes(1);
        expect(repository.markDisconnected).toHaveBeenCalledWith(tx, "t1");
    });
});
