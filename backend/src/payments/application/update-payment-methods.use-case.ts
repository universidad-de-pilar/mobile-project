import { Inject, Injectable } from "@nestjs/common";
import { atLeastOnePaymentMethod } from "../domain/payment.errors";
import { toPaymentMethodsResponse, type PaymentMethodsResponse } from "../domain/payment-methods";
import { PAYMENT_REPOSITORY, type IPaymentRepository } from "../domain/payment.repository";

export interface UpdatePaymentMethodsInput {
    cash: boolean;
}

@Injectable()
export class UpdatePaymentMethodsUseCase {
    constructor(
        @Inject(PAYMENT_REPOSITORY)
        private readonly paymentRepository: IPaymentRepository,
    ) {}

    async execute(tenantId: string, input: UpdatePaymentMethodsInput): Promise<PaymentMethodsResponse> {
        const current = await this.paymentRepository.getConfig(tenantId);
        // Mercado Pago solo se activa con OAuth (entrega 2): si se apaga efectivo, no queda ninguno.
        if (!input.cash && !current.mercadopago_enabled) throw atLeastOnePaymentMethod();

        const updated = await this.paymentRepository.updateCash(tenantId, input.cash);
        return toPaymentMethodsResponse(updated);
    }
}
