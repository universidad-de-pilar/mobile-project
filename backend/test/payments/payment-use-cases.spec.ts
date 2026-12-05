import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { ConfirmCashPaymentUseCase } from "src/payments/application/confirm-cash-payment.use-case";
import { GetOfferedPaymentMethodsUseCase } from "src/payments/application/get-offered-payment-methods.use-case";
import { GetPaymentMethodsUseCase } from "src/payments/application/get-payment-methods.use-case";
import { RefundPaymentUseCase } from "src/payments/application/refund-payment.use-case";
import { UpdatePaymentMethodsUseCase } from "src/payments/application/update-payment-methods.use-case";

const expectCode = async (promise: Promise<unknown>, type: any, code: string) => {
    const error: any = await promise.catch((e) => e);
    expect(error).toBeInstanceOf(type);
    expect(error.getResponse()).toMatchObject({ code });
    return error;
};

describe("Casos de uso de pagos", () => {
    const repository = {
        getConfig: jest.fn(),
        updateCash: jest.fn(),
        disableMercadoPago: jest.fn(),
        findOrderPayment: jest.fn(),
        confirmCash: jest.fn(),
        markRefunded: jest.fn(),
        markToRefund: jest.fn(),
        confirmMercadoPago: jest.fn(),
        markLateToRefund: jest.fn(),
    };
    const tenantRepository = { allowedStoreIds: jest.fn() };
    const config = {
        cash_enabled: true,
        mercadopago_enabled: false,
        mp_connection: "none" as const,
        mp_nickname: null,
        mp_site_id: null,
        mp_webhook_secret_loaded: false,
    };

    beforeEach(() => {
        jest.clearAllMocks();
        repository.getConfig.mockResolvedValue(config);
        repository.updateCash.mockResolvedValue(config);
        repository.disableMercadoPago.mockResolvedValue({ ...config, mp_connection: "none" });
        tenantRepository.allowedStoreIds.mockResolvedValue(null);
        repository.findOrderPayment.mockResolvedValue({
            store_id: "s1",
            payment_method: "cash",
            payment_status: "pendiente",
        });
        repository.confirmCash.mockResolvedValue(true);
        repository.markRefunded.mockResolvedValue(true);
    });

    describe("GetPaymentMethodsUseCase", () => {
        const useCase = () => new GetPaymentMethodsUseCase(repository);

        it("debe devolver los medios activos y la conexion de Mercado Pago", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: false,
                mp_connection: "none",
                mp_nickname: null,
                mp_site_id: null,
                mp_webhook_secret_loaded: false,
            });

            await expect(useCase().execute("t1")).resolves.toEqual({
                cash: { active: true },
                mercadopago: {
                    active: false, connection: "none", account: null,
                    webhook_secret_loaded: false,
                    webhook_url: expect.stringMatching(/\/webhooks\/mercadopago$/),
                },
            });
        });

        it("debe reflejar Mercado Pago activo sin conexion (entrega 2)", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: false,
                mercadopago_enabled: true,
                mp_connection: "none",
                mp_nickname: null,
                mp_site_id: null,
                mp_webhook_secret_loaded: false,
            });

            await expect(useCase().execute("t1")).resolves.toEqual({
                cash: { active: false },
                mercadopago: {
                    active: true, connection: "none", account: null,
                    webhook_secret_loaded: false,
                    webhook_url: expect.stringMatching(/\/webhooks\/mercadopago$/),
                },
            });
        });

        it("debe distinguir la conexion caida de la cuenta vinculada", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: true,
                mp_connection: "disconnected",
                mp_nickname: "MP-TIENDA",
                mp_site_id: "MLA",
                mp_webhook_secret_loaded: false,
            });

            await expect(useCase().execute("t1")).resolves.toEqual({
                cash: { active: true },
                mercadopago: {
                    active: true,
                    connection: "disconnected",
                    account: { nickname: "MP-TIENDA", site_id: "MLA" },
                    webhook_secret_loaded: false,
                    webhook_url: expect.stringMatching(/\/webhooks\/mercadopago$/),
                },
            });
        });
    });

    describe("UpdatePaymentMethodsUseCase", () => {
        const useCase = () => new UpdatePaymentMethodsUseCase(repository);

        it("debe activar o desactivar el efectivo y devolver el estado actualizado", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: true,
                mp_connection: "connected",
            });
            repository.updateCash.mockResolvedValue({
                cash_enabled: false,
                mercadopago_enabled: true,
                mp_connection: "connected",
            });

            const result = await useCase().execute("t1", { cash: false });

            expect(repository.updateCash).toHaveBeenCalledWith("t1", false);
            expect(result.cash.active).toBe(false);
        });

        it("debe fallar con 409 AT_LEAST_ONE_PAYMENT_METHOD si queda ningun medio activo", async () => {
            await expectCode(useCase().execute("t1", { cash: false }), ConflictException, "AT_LEAST_ONE_PAYMENT_METHOD");
            expect(repository.updateCash).not.toHaveBeenCalled();
            expect(repository.disableMercadoPago).not.toHaveBeenCalled();
        });

        it("debe rechazar con 400 MERCADOPAGO_REQUIRES_CREDENTIALS activar Mercado Pago", async () => {
            await expectCode(useCase().execute("t1", { cash: true, mercadopago: true }), BadRequestException, "MERCADOPAGO_REQUIRES_CREDENTIALS");
            expect(repository.updateCash).not.toHaveBeenCalled();
            expect(repository.disableMercadoPago).not.toHaveBeenCalled();
        });

        it("debe borrar la conexion al desactivar Mercado Pago", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: true,
                mp_connection: "connected",
            });
            repository.disableMercadoPago.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: false,
                mp_connection: "none",
                mp_nickname: null,
                mp_site_id: null,
                mp_webhook_secret_loaded: false,
            });

            const result = await useCase().execute("t1", { cash: true, mercadopago: false });

            expect(repository.disableMercadoPago).toHaveBeenCalledWith("t1", true);
            expect(repository.updateCash).not.toHaveBeenCalled();
            expect(result.mercadopago).toEqual({
                active: false, connection: "none", account: null,
                webhook_secret_loaded: false,
                webhook_url: expect.stringMatching(/\/webhooks\/mercadopago$/),
            });
        });

        it("debe rechazar desactivar Mercado Pago si el efectivo tambien queda apagado", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: true,
                mp_connection: "connected",
            });

            await expectCode(
                useCase().execute("t1", { cash: false, mercadopago: false }),
                ConflictException,
                "AT_LEAST_ONE_PAYMENT_METHOD",
            );
            expect(repository.disableMercadoPago).not.toHaveBeenCalled();
        });

        it("debe traducir a 409 el CHECK de la base cuando la carrera apaga el efectivo", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: true,
                mp_connection: "connected",
            });
            repository.updateCash.mockRejectedValue({ code: "23514" });

            await expectCode(useCase().execute("t1", { cash: false }), ConflictException, "AT_LEAST_ONE_PAYMENT_METHOD");
        });

        it("debe traducir a 409 el CHECK de la base cuando la carrera desactiva Mercado Pago", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: true,
                mp_connection: "connected",
            });
            repository.disableMercadoPago.mockRejectedValue({ driverError: { code: "23514" } });

            await expectCode(
                useCase().execute("t1", { cash: true, mercadopago: false }),
                ConflictException,
                "AT_LEAST_ONE_PAYMENT_METHOD",
            );
        });
    });

    describe("GetOfferedPaymentMethodsUseCase", () => {
        const useCase = () => new GetOfferedPaymentMethodsUseCase(repository);

        it("debe ofrecer solo los medios activos; Mercado Pago desconectado no se ofrece", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: true,
                mp_connection: "none",
            });

            await expect(useCase().execute("t1")).resolves.toEqual(["cash"]);
        });

        it("debe ofrecer Mercado Pago activo, conectado y con secreto de webhook cargado (E3-1)", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: true,
                mp_connection: "connected",
                mp_webhook_secret_loaded: true,
            });

            await expect(useCase().execute("t1")).resolves.toEqual(["cash", "mercadopago"]);
        });

        it("no debe ofrecer Mercado Pago conectado si falta el secreto del webhook (E3-1)", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: true,
                mercadopago_enabled: true,
                mp_connection: "connected",
                mp_webhook_secret_loaded: false,
            });

            await expect(useCase().execute("t1")).resolves.toEqual(["cash"]);
        });

        it("debe devolver la lista vacia si el comercio no ofrece ninguno", async () => {
            repository.getConfig.mockResolvedValue({
                cash_enabled: false,
                mercadopago_enabled: true,
                mp_connection: "disconnected",
            });

            await expect(useCase().execute("t1")).resolves.toEqual([]);
        });
    });

    describe("ConfirmCashPaymentUseCase", () => {
        const useCase = () => new ConfirmCashPaymentUseCase(repository, tenantRepository as any);

        it("debe confirmar el cobro en efectivo con el usuario y el local asignado", async () => {
            await useCase().execute("t1", "o1", "u1");

            expect(repository.confirmCash).toHaveBeenCalledWith("t1", "o1", "u1");
        });

        it("debe ocultar con 404 ORDER_NOT_FOUND una orden inexistente", async () => {
            repository.findOrderPayment.mockResolvedValue(null);

            await expectCode(useCase().execute("t1", "o1", "u1"), NotFoundException, "ORDER_NOT_FOUND");
            expect(repository.confirmCash).not.toHaveBeenCalled();
        });

        it("debe ocultar con 404 ORDER_NOT_FOUND la orden de un local no asignado", async () => {
            tenantRepository.allowedStoreIds.mockResolvedValue(["s2"]);

            await expectCode(useCase().execute("t1", "o1", "u1"), NotFoundException, "ORDER_NOT_FOUND");
            expect(repository.confirmCash).not.toHaveBeenCalled();
        });

        it("debe rechazar con 409 un pago que ya no esta pendiente", async () => {
            repository.findOrderPayment.mockResolvedValue({
                store_id: "s1",
                payment_method: "cash",
                payment_status: "confirmado",
            });

            const error = await expectCode(useCase().execute("t1", "o1", "u1"), ConflictException, "INVALID_PAYMENT_TRANSITION");

            expect(error.getResponse().details).toEqual({
                from: "confirmado",
                to: "confirmado",
            });
            expect(repository.confirmCash).not.toHaveBeenCalled();
        });

        it("debe rechazar con 409 una orden anterior a la funcionalidad (pago NULL)", async () => {
            repository.findOrderPayment.mockResolvedValue({
                store_id: "s1",
                payment_method: null,
                payment_status: null,
            });

            const error = await expectCode(useCase().execute("t1", "o1", "u1"), ConflictException, "INVALID_PAYMENT_TRANSITION");

            expect(error.getResponse().details).toEqual({
                from: null,
                to: "confirmado",
            });
            expect(repository.confirmCash).not.toHaveBeenCalled();
        });

        it("debe responder 409 con el estado actual si otro cambio gano la carrera", async () => {
            repository.confirmCash.mockResolvedValue(false);
            repository.findOrderPayment
                .mockResolvedValueOnce({
                    store_id: "s1",
                    payment_method: "cash",
                    payment_status: "pendiente",
                })
                .mockResolvedValueOnce({
                    store_id: "s1",
                    payment_method: "cash",
                    payment_status: "reembolsado",
                });

            const error = await expectCode(useCase().execute("t1", "o1", "u1"), ConflictException, "INVALID_PAYMENT_TRANSITION");

            expect(error.getResponse().details).toEqual({
                from: "reembolsado",
                to: "confirmado",
            });
        });

        it("debe rechazar con 409 el cobro de una orden cancelada con pago pendiente", async () => {
            // El repositorio no actualiza porque la orden esta cancelada: payment_status sigue pendiente.
            repository.confirmCash.mockResolvedValue(false);
            repository.findOrderPayment.mockResolvedValue({
                store_id: "s1",
                payment_method: "cash",
                payment_status: "pendiente",
            });

            const error = await expectCode(useCase().execute("t1", "o1", "u1"), ConflictException, "INVALID_PAYMENT_TRANSITION");

            expect(error.getResponse().details).toEqual({
                from: "pendiente",
                to: "confirmado",
            });
        });
    });

    describe("RefundPaymentUseCase", () => {
        const useCase = () => new RefundPaymentUseCase(repository, tenantRepository as any);

        it("debe marcar reembolsado un pago a_reembolsar", async () => {
            repository.findOrderPayment.mockResolvedValue({
                store_id: "s1",
                payment_method: "cash",
                payment_status: "a_reembolsar",
            });

            await useCase().execute("t1", "o1", "u1");

            expect(repository.markRefunded).toHaveBeenCalledWith("t1", "o1", "u1");
        });

        it("debe rechazar con 409 un pago pendiente", async () => {
            const error = await expectCode(useCase().execute("t1", "o1", "u1"), ConflictException, "INVALID_PAYMENT_TRANSITION");

            expect(error.getResponse().details).toEqual({
                from: "pendiente",
                to: "reembolsado",
            });
            expect(repository.markRefunded).not.toHaveBeenCalled();
        });

        it("debe fallar si el local no esta asignado", async () => {
            tenantRepository.allowedStoreIds.mockResolvedValue([]);

            await expectCode(useCase().execute("t1", "o1", "u1"), NotFoundException, "ORDER_NOT_FOUND");
            expect(repository.markRefunded).not.toHaveBeenCalled();
        });

        it("debe responder 409 con el estado actual si el reembolso ya se aplico", async () => {
            repository.findOrderPayment.mockResolvedValue({
                store_id: "s1",
                payment_method: "cash",
                payment_status: "a_reembolsar",
            });
            repository.markRefunded.mockResolvedValue(false);

            const error = await expectCode(useCase().execute("t1", "o1", "u1"), ConflictException, "INVALID_PAYMENT_TRANSITION");

            expect(error.getResponse().details).toEqual({
                from: "a_reembolsar",
                to: "reembolsado",
            });
        });
    });
});
