import { Inject, Injectable } from "@nestjs/common";
import { webhookUrl } from "src/tenants/domain/web-origin";
import { atLeastOnePaymentMethod } from "../domain/payment.errors";
import { mercadopagoRequiresCredentials } from "../domain/mercadopago-errors";
import { toPaymentMethodsResponse, type PaymentMethodsResponse } from "../domain/payment-methods";
import { PAYMENT_REPOSITORY, type IPaymentRepository } from "../domain/payment.repository";

export interface UpdatePaymentMethodsInput {
    cash: boolean;
    mercadopago?: boolean;
}

// El CHECK ck_tenants_payment_method tambien protege la carrera entre dos PATCH simultaneos.
const isCheckViolation = (error: unknown) => {
    const candidate = error as { code?: string; driverError?: { code?: string } } | null;
    return (candidate?.code ?? candidate?.driverError?.code) === "23514";
};

@Injectable()
export class UpdatePaymentMethodsUseCase {
    constructor(
        @Inject(PAYMENT_REPOSITORY)
        private readonly paymentRepository: IPaymentRepository,
    ) {}

    async execute(tenantId: string, input: UpdatePaymentMethodsInput): Promise<PaymentMethodsResponse> {
        const current = await this.paymentRepository.getConfig(tenantId);
        // Activar Mercado Pago solo es posible cargando las credenciales de la cuenta (P4).
        if (input.mercadopago === true) throw mercadopagoRequiresCredentials();

        const mercadopagoAfter = input.mercadopago === false ? false : current.mercadopago_enabled;
        if (!input.cash && !mercadopagoAfter) throw atLeastOnePaymentMethod();

        try {
            const updated = input.mercadopago === false
                ? await this.paymentRepository.disableMercadoPago(tenantId, input.cash)
                : await this.paymentRepository.updateCash(tenantId, input.cash);
            return toPaymentMethodsResponse(updated, webhookUrl());
        } catch (error) {
            // Dos PATCH concurrentes pueden pasar el pre-chequeo: el CHECK de la base decide y se traduce a 409.
            if (isCheckViolation(error)) throw atLeastOnePaymentMethod();
            throw error;
        }
    }
}
