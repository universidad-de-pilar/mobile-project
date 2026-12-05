import { NotFoundException } from "@nestjs/common";
import { GetPublicPaymentStatusUseCase } from "src/payments/application/get-public-payment-status.use-case";
import { RE_CONSULT_COOLDOWN_MS } from "src/payments/domain/mercadopago-charge";
import { MercadoPagoClientError } from "src/payments/infraestructure/mercadopago-client";

describe("GetPublicPaymentStatusUseCase", () => {
    const payments = { findOrderPayment: jest.fn(), confirmMercadoPago: jest.fn(), markLateToRefund: jest.fn() };
    const charges = {
        findByOrderId: jest.fn(),
        tryClaimReConsult: jest.fn(),
        appendEvent: jest.fn(),
        updateStatus: jest.fn(),
    };
    const tx = { query: jest.fn() };
    const unitOfWork = { run: jest.fn((work: (tx: unknown) => Promise<unknown>) => work(tx)) };
    const client = { getOrder: jest.fn() };
    const tokens = { getAccessToken: jest.fn(), markDisconnected: jest.fn() };
    const useCase = new GetPublicPaymentStatusUseCase(
        payments as any, charges as any, unitOfWork as any, client as any, tokens as any,
    );

    const charge = {
        charge_id: "c1",
        tenant_id: "t1",
        order_id: "o1",
        status: "pendiente",
        mp_order_id: "ORDTST1",
        last_checked_at: new Date(Date.now() - RE_CONSULT_COOLDOWN_MS - 1000),
    };
    const order = {
        id: "ORDTST1",
        status: "processed",
        status_detail: "accredited",
        external_reference: "o1",
        user_id: 123,
    };

    beforeEach(() => {
        jest.clearAllMocks();
        payments.findOrderPayment.mockResolvedValue({
            store_id: "s1", status: "generada", payment_method: "mercadopago", payment_status: "pendiente",
        });
        payments.confirmMercadoPago.mockResolvedValue(true);
        payments.markLateToRefund.mockResolvedValue(true);
        charges.findByOrderId.mockResolvedValue(charge);
        charges.tryClaimReConsult.mockResolvedValue(true);
        charges.appendEvent.mockResolvedValue(undefined);
        charges.updateStatus.mockResolvedValue(true);
        tokens.getAccessToken.mockResolvedValue("token");
        tokens.markDisconnected.mockResolvedValue(undefined);
        client.getOrder.mockResolvedValue(order);
    });

    it("debe responder 404 ORDER_NOT_FOUND si la orden no existe o es de otro tenant", async () => {
        payments.findOrderPayment.mockResolvedValue(null);

        const error: any = await useCase.execute("t1", "o1").catch((e) => e);

        expect(error).toBeInstanceOf(NotFoundException);
        expect(error.getResponse()).toMatchObject({ code: "ORDER_NOT_FOUND" });
        expect(charges.findByOrderId).not.toHaveBeenCalled();
    });

    it("debe devolver method, status y charge_status sin PII", async () => {
        charges.tryClaimReConsult.mockResolvedValue(false);

        const result = await useCase.execute("t1", "o1");

        expect(result).toEqual({ method: "mercadopago", status: "pendiente", charge_status: "pendiente" });
        expect(Object.keys(result).sort()).toEqual(["charge_status", "method", "status"]);
    });

    it("no debe re-consultar MP si otra request ya tomo el turno del cooldown (D2/C3)", async () => {
        charges.tryClaimReConsult.mockResolvedValue(false);

        await useCase.execute("t1", "o1");

        expect(charges.tryClaimReConsult).toHaveBeenCalledWith("c1", RE_CONSULT_COOLDOWN_MS);
        expect(client.getOrder).not.toHaveBeenCalled();
    });

    it("debe re-consultar y confirmar el pago cuando el cooldown vencio", async () => {
        charges.findByOrderId
            .mockResolvedValueOnce(charge)
            .mockResolvedValueOnce({ ...charge, status: "pagado" });

        const result = await useCase.execute("t1", "o1");

        expect(charges.tryClaimReConsult).toHaveBeenCalledWith("c1", RE_CONSULT_COOLDOWN_MS);
        expect(client.getOrder).toHaveBeenCalledWith("ORDTST1", "token");
        expect(payments.confirmMercadoPago).toHaveBeenCalledWith("t1", "o1", tx);
        expect(charges.updateStatus).toHaveBeenCalledWith("c1", "pagado");
        expect(charges.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
            event_type: "status_poll", mp_status: "processed", mp_status_detail: "accredited",
        }));
        expect(result).toEqual({ method: "mercadopago", status: "confirmado", charge_status: "pagado" });
    });

    it("debe pasar a a_reembolsar un pago aprobado sobre una orden cancelada", async () => {
        payments.findOrderPayment.mockResolvedValue({
            store_id: "s1", status: "cancelada", payment_method: "mercadopago", payment_status: "pendiente",
        });
        charges.findByOrderId
            .mockResolvedValueOnce(charge)
            .mockResolvedValueOnce({ ...charge, status: "pagado" });

        await useCase.execute("t1", "o1");

        expect(payments.markLateToRefund).toHaveBeenCalledWith("t1", "o1", tx);
        expect(payments.confirmMercadoPago).not.toHaveBeenCalled();
    });

    it.each([
        ["canceled", "canceled_transaction", "cancelado"],
        ["expired", "expired", "vencido"],
        ["failed", "rejected", "fallido"],
    ])("debe actualizar el cobro a %s sin confirmar el pago", async (status, detail, expected) => {
        client.getOrder.mockResolvedValue({ ...order, status, status_detail: detail });

        await useCase.execute("t1", "o1");

        expect(charges.updateStatus).toHaveBeenCalledWith("c1", expected);
        expect(payments.confirmMercadoPago).not.toHaveBeenCalled();
    });

    it("debe devolver el estado actual si MP no responde, sin romper el GET", async () => {
        client.getOrder.mockRejectedValue(new MercadoPagoClientError("unavailable"));

        const result = await useCase.execute("t1", "o1");

        expect(result).toEqual({ method: "mercadopago", status: "pendiente", charge_status: "pendiente" });
        expect(charges.tryClaimReConsult).toHaveBeenCalledWith("c1", RE_CONSULT_COOLDOWN_MS);
    });

    it("debe marcar disconnected ante un 401 de la re-consulta y devolver el estado actual", async () => {
        client.getOrder.mockRejectedValue(new MercadoPagoClientError("invalid_credentials"));

        const result = await useCase.execute("t1", "o1");

        expect(tokens.markDisconnected).toHaveBeenCalledWith("t1");
        expect(result.charge_status).toBe("pendiente");
    });

    it("no debe tocar el cobro si la orden re-consultada no es la nuestra", async () => {
        client.getOrder.mockResolvedValue({ ...order, external_reference: "otra" });

        await useCase.execute("t1", "o1");

        expect(charges.appendEvent).not.toHaveBeenCalled();
        expect(charges.updateStatus).not.toHaveBeenCalled();
    });

    it("no debe re-consultar si la orden no es de Mercado Pago", async () => {
        payments.findOrderPayment.mockResolvedValue({
            store_id: "s1", status: "generada", payment_method: "cash", payment_status: "pendiente",
        });

        const result = await useCase.execute("t1", "o1");

        expect(client.getOrder).not.toHaveBeenCalled();
        expect(result).toEqual({ method: "cash", status: "pendiente", charge_status: "pendiente" });
    });

    it("debe mostrar vencido en lectura si expires_at ya paso, sin escribir (D3/P6)", async () => {
        charges.tryClaimReConsult.mockResolvedValue(false);
        charges.findByOrderId.mockResolvedValue({ ...charge, expires_at: new Date(Date.now() - 1000) });

        const result = await useCase.execute("t1", "o1");

        expect(result.charge_status).toBe("vencido");
        expect(charges.updateStatus).not.toHaveBeenCalled();
        expect(charges.appendEvent).not.toHaveBeenCalled();
    });

    it("no debe mostrar vencido si el cobro ya esta pagado", async () => {
        charges.tryClaimReConsult.mockResolvedValue(false);
        charges.findByOrderId.mockResolvedValue({
            ...charge, status: "pagado", expires_at: new Date(Date.now() - 1000),
        });

        await expect(useCase.execute("t1", "o1")).resolves.toMatchObject({ charge_status: "pagado" });
    });

    it("debe devolver el estado local si falla la auditoria del polling (D6)", async () => {
        charges.appendEvent.mockRejectedValue(new Error("audit down"));
        client.getOrder.mockResolvedValue({ ...order, status: "canceled", status_detail: "canceled_transaction" });

        await expect(useCase.execute("t1", "o1")).resolves.toMatchObject({ method: "mercadopago" });
    });

    it("debe devolver el estado local si falla el update del cobro (D6)", async () => {
        charges.updateStatus.mockRejectedValue(new Error("db down"));
        client.getOrder.mockResolvedValue({ ...order, status: "canceled", status_detail: "canceled_transaction" });

        await expect(useCase.execute("t1", "o1")).resolves.toMatchObject({ charge_status: "pendiente" });
    });
});
