import { PostgreMercadoPagoConnectionRepository } from "src/payments/infraestructure/postgre-mercadopago-connection.repository";
jest.mock("@nestjs/typeorm", () => ({
    InjectDataSource: () => () => undefined,
}));

// Sin base real: se verifica el contrato del SQL y de sus parametros.
describe("PostgreMercadoPagoConnectionRepository", () => {
    const dataSource = { query: jest.fn() };
    const repository = new PostgreMercadoPagoConnectionRepository(dataSource as any);

    beforeEach(() => jest.clearAllMocks());

    it("debe leer la conexion del comercio sin lock", async () => {
        const row = {
            tenant_id: "t1",
            mp_user_id: "123",
            access_token_enc: "access-enc",
            webhook_secret_enc: "secret-enc",
            mp_nickname: "MP-TIENDA",
            mp_site_id: "MLA",
            status: "connected",
        };
        dataSource.query.mockResolvedValue([row]);

        await expect(repository.findConnection("t1")).resolves.toEqual(row);

        const [sql, params] = dataSource.query.mock.calls[0];
        expect(sql).toContain("FROM mercadopago_connections WHERE tenant_id = $1");
        expect(sql).not.toContain("FOR UPDATE");
        expect(params).toEqual(["t1"]);
    });

    it("debe devolver null si el comercio no tiene conexion", async () => {
        dataSource.query.mockResolvedValue([]);

        await expect(repository.findConnection("t1")).resolves.toBeNull();
    });

    it("debe resolver el comercio duenio de un mp_user_id", async () => {
        dataSource.query.mockResolvedValue([{ tenant_id: "t1" }]);

        await expect(repository.findTenantByMpUserId("123")).resolves.toBe("t1");

        const [sql, params] = dataSource.query.mock.calls[0];
        expect(sql).toContain("SELECT tenant_id FROM mercadopago_connections WHERE mp_user_id = $1");
        expect(params).toEqual(["123"]);
    });

    it("debe hacer upsert con token, secreto, nickname y site_id", async () => {
        const tx = { query: jest.fn().mockResolvedValue([]) };

        await repository.upsertConnection(tx as any, {
            tenant_id: "t1",
            mp_user_id: "123",
            access_token_enc: "access-enc",
            webhook_secret_enc: "secret-enc",
            mp_nickname: "MP-TIENDA",
            mp_site_id: "MLA",
            connected_by: "u1",
        });

        const [sql, params] = tx.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("INSERT INTO mercadopago_connections");
        expect(compact).toContain("webhook_secret_enc, mp_nickname, mp_site_id");
        expect(compact).toContain("ON CONFLICT (tenant_id) DO UPDATE SET");
        expect(compact).toContain("status = 'connected'");
        expect(params).toEqual(["t1", "123", "access-enc", "secret-enc", "MP-TIENDA", "MLA", "u1"]);
    });

    it("un secreto NULL debe conservar el existente al recargar credenciales (PP9)", async () => {
        const tx = { query: jest.fn().mockResolvedValue([]) };

        await repository.upsertConnection(tx as any, {
            tenant_id: "t1",
            mp_user_id: "123",
            access_token_enc: "access-enc",
            webhook_secret_enc: null,
            mp_nickname: null,
            mp_site_id: null,
            connected_by: "u1",
        });

        const [sql] = tx.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain(
            "webhook_secret_enc = COALESCE(EXCLUDED.webhook_secret_enc, mercadopago_connections.webhook_secret_enc)",
        );
    });

    it("debe marcar la conexion como desconectada sin borrar los tokens", async () => {
        const tx = { query: jest.fn().mockResolvedValue([]) };

        await repository.markDisconnected(tx as any, "t1");

        const [sql, params] = tx.query.mock.calls[0];
        expect(sql).toContain("SET status = 'disconnected', updated_at = now() WHERE tenant_id = $1");
        expect(params).toEqual(["t1"]);
    });

    it("debe activar o desactivar Mercado Pago en el comercio", async () => {
        const tx = { query: jest.fn().mockResolvedValue([]) };

        await repository.setMercadoPagoEnabled(tx as any, "t1", true);

        const [sql, params] = tx.query.mock.calls[0];
        expect(sql).toContain("UPDATE tenants SET mercadopago_enabled = $2 WHERE tenant_id = $1");
        expect(params).toEqual(["t1", true]);
    });
});
