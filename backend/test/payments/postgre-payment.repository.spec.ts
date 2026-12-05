import { PostgrePaymentRepository } from "src/payments/infraestructure/postgre-payment.repository";
jest.mock("@nestjs/typeorm", () => ({
    InjectDataSource: () => () => undefined,
}));

// Sin base real: se verifica el contrato del SQL y de sus parametros.
describe("PostgrePaymentRepository", () => {
    const dataSource = { query: jest.fn() };
    const repository = new PostgrePaymentRepository(dataSource as any);

    beforeEach(() => jest.clearAllMocks());

    it("debe leer la configuracion de medios del tenant y la conexion de Mercado Pago", async () => {
        dataSource.query.mockResolvedValue([{
            cash_enabled: true,
            mercadopago_enabled: false,
            mp_connection: "none",
            mp_nickname: null,
            mp_site_id: null,
            mp_webhook_secret_loaded: false,
        }]);

        await expect(repository.getConfig("t1")).resolves.toEqual({
            cash_enabled: true,
            mercadopago_enabled: false,
            mp_connection: "none",
            mp_nickname: null,
            mp_site_id: null,
            mp_webhook_secret_loaded: false,
        });

        const [sql, params] = dataSource.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("SELECT t.cash_enabled, t.mercadopago_enabled, coalesce(c.status, 'none') AS mp_connection");
        expect(compact).toContain("c.mp_nickname, c.mp_site_id");
        expect(compact).toContain("COALESCE((c.webhook_secret_enc IS NOT NULL), false) AS mp_webhook_secret_loaded");
        expect(compact).toContain("LEFT JOIN mercadopago_connections c ON c.tenant_id = t.tenant_id");
        expect(compact).toContain("WHERE t.tenant_id = $1");
        expect(params).toEqual(["t1"]);
    });

    it("debe actualizar solo el efectivo del tenant y devolver el estado completo", async () => {
        dataSource.query.mockResolvedValue([{
            cash_enabled: false,
            mercadopago_enabled: true,
            mp_connection: "connected",
            mp_nickname: "MP-TIENDA",
            mp_site_id: "MLA",
            mp_webhook_secret_loaded: true,
        }]);

        await repository.updateCash("t1", false);

        const [sql, params] = dataSource.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("UPDATE tenants SET cash_enabled = $2 WHERE tenant_id = $1");
        expect(compact).toContain("RETURNING tenant_id, cash_enabled, mercadopago_enabled");
        expect(compact).toContain("c.mp_nickname, c.mp_site_id");
        expect(compact).toContain("COALESCE((c.webhook_secret_enc IS NOT NULL), false) AS mp_webhook_secret_loaded");
        expect(compact).toContain("LEFT JOIN mercadopago_connections c ON c.tenant_id = u.tenant_id");
        expect(params).toEqual(["t1", false]);
    });

    it("debe borrar la conexion y apagar Mercado Pago en la misma sentencia", async () => {
        dataSource.query.mockResolvedValue([{
            cash_enabled: true,
            mercadopago_enabled: false,
            mp_connection: "none",
            mp_nickname: null,
            mp_site_id: null,
            mp_webhook_secret_loaded: false,
        }]);

        await expect(repository.disableMercadoPago("t1", true)).resolves.toEqual({
            cash_enabled: true,
            mercadopago_enabled: false,
            mp_connection: "none",
            mp_nickname: null,
            mp_site_id: null,
            mp_webhook_secret_loaded: false,
        });

        const [sql, params] = dataSource.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("DELETE FROM mercadopago_connections WHERE tenant_id = $1");
        expect(compact).toContain("mercadopago_enabled = false");
        expect(compact).toContain("null::text AS mp_nickname, null::text AS mp_site_id, false AS mp_webhook_secret_loaded");
        expect(params).toEqual(["t1", true]);
    });

    describe("findOrderPayment", () => {
        it("debe leer solo las columnas de pago de la orden del tenant", async () => {
            dataSource.query.mockResolvedValue([{ store_id: "s1", status: "generada", payment_method: "cash", payment_status: "pendiente" }]);

            await expect(repository.findOrderPayment("t1", "o1")).resolves.toEqual({
                store_id: "s1",
                status: "generada",
                payment_method: "cash",
                payment_status: "pendiente",
            });

            const [sql, params] = dataSource.query.mock.calls[0];
            expect(sql).toContain("SELECT store_id, status, payment_method, payment_status FROM orders");
            expect(sql).toContain("tenant_id = $1 AND order_id = $2");
            expect(sql).not.toContain("FOR UPDATE");
            expect(params).toEqual(["t1", "o1"]);
        });

        it("debe bloquear la fila con FOR UPDATE dentro de la transaccion", async () => {
            const tx = { query: jest.fn().mockResolvedValue([]) };

            await expect(repository.findOrderPayment("t1", "o1", tx as any)).resolves.toBeNull();

            const [sql, params] = tx.query.mock.calls[0];
            expect(sql).toContain("WHERE tenant_id = $1 AND order_id = $2 FOR UPDATE");
            expect(params).toEqual(["t1", "o1"]);
            expect(dataSource.query).not.toHaveBeenCalled();
        });
    });

    it("debe confirmar el efectivo solo desde pendiente y registrar quien y cuando", async () => {
        dataSource.query.mockResolvedValue([[], 1]);

        await expect(repository.confirmCash("t1", "o1", "u1")).resolves.toBe(true);

        const [sql, params] = dataSource.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("payment_method = 'cash', payment_status = 'confirmado'");
        expect(compact).toContain("payment_confirmed_at = now(), payment_confirmed_by = $3");
        expect(compact).toContain("payment_status = 'pendiente'");
        expect(compact).toContain("status <> 'cancelada'");
        expect(params).toEqual(["t1", "o1", "u1"]);
    });

    it("debe devolver false si la confirmacion pierde la carrera", async () => {
        dataSource.query.mockResolvedValue([[], 0]);

        await expect(repository.confirmCash("t1", "o1", "u1")).resolves.toBe(false);
    });

    it("debe marcar reembolsado solo desde a_reembolsar y registrar quien y cuando", async () => {
        dataSource.query.mockResolvedValue([[], 1]);

        await expect(repository.markRefunded("t1", "o1", "u1")).resolves.toBe(true);

        const [sql, params] = dataSource.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("payment_status = 'reembolsado', refunded_at = now(), refunded_by = $3");
        expect(compact).toContain("payment_status = 'a_reembolsar'");
        expect(params).toEqual(["t1", "o1", "u1"]);
    });

    it("debe pasar a a_reembolsar solo desde confirmado, con el ejecutor de la transaccion", async () => {
        const tx = { query: jest.fn().mockResolvedValue([[], 1]) };

        await expect(repository.markToRefund("t1", "o1", tx as any)).resolves.toBe(true);

        const [sql, params] = tx.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("payment_status = 'a_reembolsar'");
        expect(compact).toContain("WHERE tenant_id = $1 AND order_id = $2 AND payment_status = 'confirmado'");
        expect(params).toEqual(["t1", "o1"]);
        expect(dataSource.query).not.toHaveBeenCalled();
    });

    it("debe confirmar Mercado Pago solo desde pendiente y sin orden cancelada", async () => {
        dataSource.query.mockResolvedValue([[], 1]);

        await expect(repository.confirmMercadoPago("t1", "o1")).resolves.toBe(true);

        const [sql, params] = dataSource.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("payment_method = 'mercadopago', payment_status = 'confirmado'");
        expect(compact).toContain("payment_confirmed_at = now()");
        expect(compact).toContain("payment_status = 'pendiente'");
        expect(compact).toContain("status <> 'cancelada'");
        expect(params).toEqual(["t1", "o1"]);
    });

    it("debe pasar a a_reembolsar un pago aprobado sobre una orden cancelada", async () => {
        const tx = { query: jest.fn().mockResolvedValue([[], 1]) };

        await expect(repository.markLateToRefund("t1", "o1", tx as any)).resolves.toBe(true);

        const [sql, params] = tx.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("payment_status = 'a_reembolsar'");
        expect(compact).toContain("payment_status = 'pendiente'");
        expect(compact).toContain("status = 'cancelada'");
        expect(params).toEqual(["t1", "o1"]);
        expect(dataSource.query).not.toHaveBeenCalled();
    });
});
