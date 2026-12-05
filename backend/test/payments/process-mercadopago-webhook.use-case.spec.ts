import { InternalServerErrorException, UnauthorizedException } from "@nestjs/common";
import { createHmac } from "node:crypto";
import { ProcessMercadoPagoWebhookUseCase } from "src/payments/application/process-mercadopago-webhook.use-case";
import { buildManifest } from "src/payments/domain/webhook-signature";
import { MercadoPagoClientError } from "src/payments/infraestructure/mercadopago-client";

const SECRET = "secreto";
const DATA_ID = "ORDTST1";
const REQUEST_ID = "req-1";
const TS = "1700000000000";
const sign = (dataId = DATA_ID, requestId = REQUEST_ID, ts = TS) =>
    `ts=${ts},v1=${createHmac("sha256", SECRET).update(buildManifest(dataId, requestId, ts)).digest("hex")}`;

describe("ProcessMercadoPagoWebhookUseCase", () => {
    const charges = { findByMpOrderId: jest.fn(), appendEvent: jest.fn(), updateStatus: jest.fn() };
    const payments = { findOrderPayment: jest.fn(), confirmMercadoPago: jest.fn(), markLateToRefund: jest.fn() };
    const tx = { query: jest.fn() };
    const unitOfWork = { run: jest.fn((work: (tx: unknown) => Promise<unknown>) => work(tx)) };
    const client = { getOrder: jest.fn() };
    const tokens = {
        getWebhookSecret: jest.fn(),
        getAccessToken: jest.fn(),
        getMpUserId: jest.fn(),
        markDisconnected: jest.fn(),
    };
    const useCase = new ProcessMercadoPagoWebhookUseCase(
        charges as any, payments as any, unitOfWork as any, client as any, tokens as any,
    );

    const charge = {
        charge_id: "c1", tenant_id: "t1", order_id: "o1", status: "pendiente", mp_order_id: DATA_ID,
    };
    const order = {
        id: DATA_ID,
        status: "processed",
        status_detail: "accredited",
        external_reference: "o1",
        user_id: 123,
        payer: { email: "cliente@example.com" },
        transactions: { payments: [{ id: "PAY1", status: "approved", card: { last_four: "0604" } }] },
    };
    const input = { type: "order", dataId: DATA_ID, requestId: REQUEST_ID, signature: sign() };

    beforeEach(() => {
        jest.clearAllMocks();
        charges.findByMpOrderId.mockResolvedValue(charge);
        charges.appendEvent.mockResolvedValue(undefined);
        charges.updateStatus.mockResolvedValue(true);
        payments.findOrderPayment.mockResolvedValue({
            store_id: "s1", status: "generada", payment_method: "mercadopago", payment_status: "pendiente",
        });
        payments.confirmMercadoPago.mockResolvedValue(true);
        payments.markLateToRefund.mockResolvedValue(true);
        tokens.getWebhookSecret.mockResolvedValue(SECRET);
        tokens.getAccessToken.mockResolvedValue("token");
        tokens.getMpUserId.mockResolvedValue("123");
        tokens.markDisconnected.mockResolvedValue(undefined);
        client.getOrder.mockResolvedValue(order);
    });

    it("debe ignorar una notificacion que no es de tipo order", async () => {
        await useCase.execute({ ...input, type: "payment" });

        expect(charges.findByMpOrderId).not.toHaveBeenCalled();
    });

    it("debe responder 200 sin efectos si la orden no es nuestra", async () => {
        charges.findByMpOrderId.mockResolvedValue(null);

        await expect(useCase.execute(input)).resolves.toBeUndefined();

        expect(client.getOrder).not.toHaveBeenCalled();
    });

    it("debe fallar con 500 si el comercio no tiene secreto cargado", async () => {
        tokens.getWebhookSecret.mockResolvedValue(null);

        const error: any = await useCase.execute(input).catch((e) => e);

        expect(error).toBeInstanceOf(InternalServerErrorException);
        expect(error.getResponse()).toMatchObject({ code: "MERCADOPAGO_WEBHOOK_FAILED" });
        expect(client.getOrder).not.toHaveBeenCalled();
    });

    it("debe rechazar con 401 una firma invalida", async () => {
        const error: any = await useCase.execute({
            ...input, signature: `ts=${TS},v1=${"0".repeat(64)}`,
        }).catch((e) => e);

        expect(error).toBeInstanceOf(UnauthorizedException);
        expect(error.getResponse()).toMatchObject({ code: "INVALID_WEBHOOK_SIGNATURE" });
        expect(client.getOrder).not.toHaveBeenCalled();
    });

    it("debe responder 500 si falla la re-consulta para que MP reintente", async () => {
        client.getOrder.mockRejectedValue(new MercadoPagoClientError("unavailable"));

        await expect(useCase.execute(input)).rejects.toBeInstanceOf(InternalServerErrorException);
        expect(charges.appendEvent).not.toHaveBeenCalled();
    });

    it("debe marcar disconnected y responder 500 ante un 401 de la re-consulta", async () => {
        client.getOrder.mockRejectedValue(new MercadoPagoClientError("invalid_credentials"));

        await expect(useCase.execute(input)).rejects.toBeInstanceOf(InternalServerErrorException);
        expect(tokens.markDisconnected).toHaveBeenCalledWith("t1");
    });

    it("debe responder 200 si external_reference no es la orden del cobro", async () => {
        client.getOrder.mockResolvedValue({ ...order, external_reference: "otra" });

        await useCase.execute(input);

        expect(charges.appendEvent).not.toHaveBeenCalled();
        expect(payments.confirmMercadoPago).not.toHaveBeenCalled();
    });

    it("debe responder 200 si user_id no es la cuenta conectada", async () => {
        client.getOrder.mockResolvedValue({ ...order, user_id: 999 });

        await useCase.execute(input);

        expect(charges.appendEvent).not.toHaveBeenCalled();
    });

    it("debe normalizar user_id numerico o string antes de comparar", async () => {
        client.getOrder.mockResolvedValue({ ...order, user_id: "123" });

        await useCase.execute(input);

        expect(payments.confirmMercadoPago).toHaveBeenCalledWith("t1", "o1", tx);
    });

    it("debe confirmar el pago idempotentemente y marcar el cobro pagado", async () => {
        await useCase.execute(input);

        expect(unitOfWork.run).toHaveBeenCalledTimes(1);
        expect(payments.findOrderPayment).toHaveBeenCalledWith("t1", "o1", tx);
        expect(payments.confirmMercadoPago).toHaveBeenCalledWith("t1", "o1", tx);
        expect(charges.updateStatus).toHaveBeenCalledWith("c1", "pagado");
        expect(charges.appendEvent).toHaveBeenCalledWith(expect.objectContaining({
            event_type: "webhook", mp_status: "processed", mp_status_detail: "accredited", mp_payment_id: "PAY1",
        }));
        const event = charges.appendEvent.mock.calls[0][0];
        expect(JSON.stringify(event.mp_response_json)).not.toContain("payer");
        expect(JSON.stringify(event.mp_response_json)).not.toContain("cliente@example.com");
    });

    it("no debe confirmar dos veces un pago ya resuelto", async () => {
        payments.findOrderPayment.mockResolvedValue({
            store_id: "s1", status: "generada", payment_method: "mercadopago", payment_status: "confirmado",
        });

        await useCase.execute(input);

        expect(payments.confirmMercadoPago).not.toHaveBeenCalled();
        expect(payments.markLateToRefund).not.toHaveBeenCalled();
        expect(charges.updateStatus).toHaveBeenCalledWith("c1", "pagado");
    });

    it("debe pasar a a_reembolsar un pago aprobado sobre una orden cancelada (D6)", async () => {
        payments.findOrderPayment.mockResolvedValue({
            store_id: "s1", status: "cancelada", payment_method: "mercadopago", payment_status: "pendiente",
        });

        await useCase.execute(input);

        expect(payments.markLateToRefund).toHaveBeenCalledWith("t1", "o1", tx);
        expect(payments.confirmMercadoPago).not.toHaveBeenCalled();
    });

    it.each([
        ["canceled", "canceled_transaction", "cancelado"],
        ["expired", "expired", "vencido"],
        ["failed", "rejected", "fallido"],
    ])("debe actualizar el cobro a %s sin tocar el pago", async (status, detail, expected) => {
        client.getOrder.mockResolvedValue({ ...order, status, status_detail: detail });

        await useCase.execute(input);

        expect(charges.updateStatus).toHaveBeenCalledWith("c1", expected);
        expect(payments.findOrderPayment).not.toHaveBeenCalled();
    });

    it("debe dejar pendiente el cobro con status created", async () => {
        client.getOrder.mockResolvedValue({ ...order, status: "created", status_detail: null });

        await useCase.execute(input);

        expect(charges.updateStatus).not.toHaveBeenCalled();
    });

    it("debe re-consultar con el id original sin pasarlo a minusculas", async () => {
        const upper = "ORDTSTABC";
        charges.findByMpOrderId.mockResolvedValue({ ...charge, mp_order_id: upper });
        client.getOrder.mockResolvedValue({ ...order, id: upper });

        await useCase.execute({ ...input, dataId: upper, signature: sign(upper) });

        expect(charges.findByMpOrderId).toHaveBeenCalledWith(upper);
        expect(client.getOrder).toHaveBeenCalledWith(upper, "token");
    });
});
