import { Inject, Injectable } from "@nestjs/common";
import { offeredPaymentMethods } from "../domain/payment-methods";
import type { PaymentMethod } from "../domain/payment-status";
import { PAYMENT_REPOSITORY, type IPaymentRepository } from "../domain/payment.repository";

@Injectable()
export class GetOfferedPaymentMethodsUseCase {
    constructor(
        @Inject(PAYMENT_REPOSITORY)
        private readonly paymentRepository: IPaymentRepository,
    ) {}

    async execute(tenantId: string): Promise<PaymentMethod[]> {
        return offeredPaymentMethods(await this.paymentRepository.getConfig(tenantId));
    }
}
