import { Inject, Injectable } from "@nestjs/common";
import { canAccessStore } from "src/tenants/domain/store-access";
import { TENANT_REPOSITORY, type ITenantRepository } from "src/tenants/domain/tenant.repository";
import { orderNotFound } from "../domain/payment.errors";
import { PAYMENT_REPOSITORY, type IPaymentRepository } from "../domain/payment.repository";
import { assertPaymentTransition, invalidPaymentTransition } from "../domain/payment-status";

@Injectable()
export class ConfirmCashPaymentUseCase {
    constructor(
        @Inject(PAYMENT_REPOSITORY)
        private readonly paymentRepository: IPaymentRepository,
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
    ) {}

    async execute(tenantId: string, orderId: string, userId: string): Promise<void> {
        const order = await this.paymentRepository.findOrderPayment(tenantId, orderId);
        // 404 uniforme: una orden de un local no asignado se oculta como inexistente.
        if (!order || !(await canAccessStore(this.tenantRepository, tenantId, userId, order.store_id))) throw orderNotFound();

        assertPaymentTransition(order.payment_status, "confirmado");

        if (!(await this.paymentRepository.confirmCash(tenantId, orderId, userId))) {
            const current = await this.paymentRepository.findOrderPayment(tenantId, orderId);
            if (!current) throw orderNotFound();
            throw invalidPaymentTransition(current.payment_status, "confirmado");
        }
    }
}
