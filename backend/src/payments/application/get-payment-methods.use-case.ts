import { Inject, Injectable } from "@nestjs/common";
import { webhookUrl } from "src/tenants/domain/web-origin";
import { toPaymentMethodsResponse, type PaymentMethodsResponse } from "../domain/payment-methods";
import { PAYMENT_REPOSITORY, type IPaymentRepository } from "../domain/payment.repository";

@Injectable()
export class GetPaymentMethodsUseCase {
    constructor(
        @Inject(PAYMENT_REPOSITORY)
        private readonly paymentRepository: IPaymentRepository,
    ) {}

    async execute(tenantId: string): Promise<PaymentMethodsResponse> {
        return toPaymentMethodsResponse(await this.paymentRepository.getConfig(tenantId), webhookUrl());
    }
}
