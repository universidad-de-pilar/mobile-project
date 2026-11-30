import { PostgrePaymentRepository } from "src/payments/infraestructure/postgre-payment.repository";
jest.mock("@nestjs/typeorm", () => ({
    InjectDataSource: () => () => undefined,
}));

// Sin base real: se verifica el contrato del SQL y de sus parametros.
describe("PostgrePaymentRepository", () => {
    const dataSource = { query: jest.fn() };
    const repository = new PostgrePaymentRepository(dataSource as any);

    beforeEach(() => jest.clearAllMocks());

    it("debe leer la configuracion de medios del tenant", async () => {
        dataSource.query.mockResolvedValue([{ cash_enabled: true, mercadopago_enabled: false }]);

        await expect(repository.getConfig("t1")).resolves.toEqual({
            cash_enabled: true,
            mercadopago_enabled: false,
        });

        const [sql, params] = dataSource.query.mock.calls[0];
        expect(sql).toContain("SELECT cash_enabled, mercadopago_enabled FROM tenants WHERE tenant_id = $1");
        expect(params).toEqual(["t1"]);
    });

    it("debe actualizar solo el efectivo del tenant y devolver el estado completo", async () => {
        dataSource.query.mockResolvedValue([{ cash_enabled: false, mercadopago_enabled: true }]);

        await repository.updateCash("t1", false);

        const [sql, params] = dataSource.query.mock.calls[0];
        expect(sql).toContain("UPDATE tenants SET cash_enabled = $2 WHERE tenant_id = $1");
        expect(sql).toContain("RETURNING cash_enabled, mercadopago_enabled");
        expect(params).toEqual(["t1", false]);
    });

    describe("findOrderPayment", () => {
        it("debe leer solo las columnas de pago de la orden del tenant", async () => {
            dataSource.query.mockResolvedValue([{ store_id: "s1", payment_method: "cash", payment_status: "pendiente" }]);

            await expect(repository.findOrderPayment("t1", "o1")).resolves.toEqual({
                store_id: "s1",
                payment_method: "cash",
                payment_status: "pendiente",
            });

            const [sql, params] = dataSource.query.mock.calls[0];
            expect(sql).toContain("SELECT store_id, payment_method, payment_status FROM orders");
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
});
