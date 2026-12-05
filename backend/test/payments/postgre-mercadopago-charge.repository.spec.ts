import { PostgreMercadoPagoChargeRepository } from "src/payments/infraestructure/postgre-mercadopago-charge.repository";
jest.mock("@nestjs/typeorm", () => ({
    InjectDataSource: () => () => undefined,
}));

describe("PostgreMercadoPagoChargeRepository", () => {
    const dataSource = { query: jest.fn() };
    const repository = new PostgreMercadoPagoChargeRepository(dataSource as any);

    beforeEach(() => jest.clearAllMocks());

    it("debe insertar el cobro antes de llamar a MP con mp_order_id y checkout_url en NULL", async () => {
        dataSource.query.mockResolvedValue([]);

        await repository.insert({
            charge_id: "c1", tenant_id: "t1", order_id: "o1", store_id: "s1", type: "online",
        });

        const [sql, params] = dataSource.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("INSERT INTO mercadopago_charges");
        expect(compact).toContain("VALUES ($1, $2, $3, $4, $5, 'pendiente')");
        expect(params).toEqual(["c1", "t1", "o1", "s1", "online"]);
    });

    it("debe completar el cobro con el id, la URL y el vencimiento de MP", async () => {
        dataSource.query.mockResolvedValue([[], 1]);
        const expiresAt = new Date("2026-12-05T11:00:00.000Z");

        await repository.complete("c1", "ORDTST1", "https://mp/checkout", expiresAt);

        const [sql, params] = dataSource.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("SET mp_order_id = $2, checkout_url = $3, expires_at = $4, status = 'pendiente'");
        expect(compact).toContain("WHERE charge_id = $1");
        expect(params).toEqual(["c1", "ORDTST1", "https://mp/checkout", expiresAt]);
    });

    it("debe marcar fallido un alta que no llego a MP sin pisar un pago pagado (D5)", async () => {
        dataSource.query.mockResolvedValue([[], 1]);

        await repository.markFailed("c1");

        const [sql, params] = dataSource.query.mock.calls[0];
        expect(sql).toContain("status = 'fallido'");
        expect(sql).toContain("AND status <> 'pagado'");
        expect(params).toEqual(["c1"]);
    });

    it("debe actualizar el estado y devolver si afecto filas", async () => {
        dataSource.query.mockResolvedValue([[], 1]);

        await expect(repository.updateStatus("c1", "pagado")).resolves.toBe(true);

        const [sql, params] = dataSource.query.mock.calls[0];
        expect(sql).toContain("SET status = $2, updated_at = now()");
        expect(sql).toContain("AND status <> 'pagado'");
        expect(params).toEqual(["c1", "pagado"]);
    });

    it("no debe pisar un cobro pagado con una respuesta atrasada (D5)", async () => {
        dataSource.query.mockResolvedValue([[], 0]);

        await expect(repository.updateStatus("c1", "cancelado")).resolves.toBe(false);

        const [sql] = dataSource.query.mock.calls[0];
        expect(sql).toContain("AND status <> 'pagado'");
    });

    it("debe reclamar el turno de re-consulta con un UPDATE condicional (D2)", async () => {
        dataSource.query.mockResolvedValue([[{ charge_id: "c1" }], 1]);

        await expect(repository.tryClaimReConsult("c1", 5000)).resolves.toBe(true);

        const [sql, params] = dataSource.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("SET last_checked_at = now()");
        expect(compact).toContain("last_checked_at IS NULL OR last_checked_at < now() - ($2::int * interval '1 millisecond')");
        expect(compact).toContain("RETURNING charge_id");
        expect(params).toEqual(["c1", 5000]);
    });

    it("no debe reclamar el turno si otra request ya lo tomo (D2)", async () => {
        dataSource.query.mockResolvedValue([[], 0]);

        await expect(repository.tryClaimReConsult("c1", 5000)).resolves.toBe(false);
    });

    it("debe buscar el cobro por mp_order_id sin distinguir mayusculas", async () => {
        const charge = { charge_id: "c1", mp_order_id: "ORDTST1" };
        dataSource.query.mockResolvedValue([charge]);

        await expect(repository.findByMpOrderId("ORDTST1")).resolves.toBe(charge);

        const [sql, params] = dataSource.query.mock.calls[0];
        expect(sql).toContain("lower(mp_order_id) = lower($1)");
        expect(params).toEqual(["ORDTST1"]);
    });

    it("debe devolver null si no hay cobro para el mp_order_id", async () => {
        dataSource.query.mockResolvedValue([]);

        await expect(repository.findByMpOrderId("ORDX")).resolves.toBeNull();
    });

    it("debe leer el ultimo cobro de una orden", async () => {
        const charge = { charge_id: "c1", order_id: "o1" };
        dataSource.query.mockResolvedValue([charge]);

        await expect(repository.findByOrderId("o1")).resolves.toBe(charge);

        const [sql, params] = dataSource.query.mock.calls[0];
        expect(sql).toContain("WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1");
        expect(params).toEqual(["o1"]);
    });

    it("debe anexar el evento con el JSON filtrado serializado", async () => {
        dataSource.query.mockResolvedValue([]);

        await repository.appendEvent({
            charge_id: "c1",
            event_type: "webhook",
            mp_status: "processed",
            mp_status_detail: "accredited",
            mp_payment_id: "PAY1",
            mp_response_json: { id: "ORDTST1", status: "processed" },
        });

        const [sql, params] = dataSource.query.mock.calls[0];
        const compact = sql.replace(/\s+/g, " ");
        expect(compact).toContain("INSERT INTO mercadopago_charge_events");
        expect(compact).toContain("$6::jsonb");
        expect(params).toEqual([
            "c1", "webhook", "processed", "accredited", "PAY1", JSON.stringify({ id: "ORDTST1", status: "processed" }),
        ]);
    });
});
