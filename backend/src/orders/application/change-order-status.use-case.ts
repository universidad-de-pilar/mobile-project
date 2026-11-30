import { Inject, Injectable } from "@nestjs/common";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { PAYMENT_REPOSITORY, type IPaymentRepository } from "src/payments/domain/payment.repository";
import { invalidPaymentTransition } from "src/payments/domain/payment-status";
import { canAccessStore } from "src/tenants/domain/store-access";
import { TENANT_REPOSITORY, type ITenantRepository } from "src/tenants/domain/tenant.repository";
import { invalidStatusTransition, orderNotFound } from "../domain/order.errors";
import { ORDER_REPOSITORY, type IOrderRepository } from "../domain/order.repository";
import { allowedTransitions, assertTransition, OrderStatus } from "../domain/order-status";

@Injectable()
export class ChangeOrderStatusUseCase {

    constructor(
        @Inject(ORDER_REPOSITORY)
        private readonly orderRepository: IOrderRepository,
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
        @Inject(PAYMENT_REPOSITORY)
        private readonly paymentRepository: IPaymentRepository,
    ){}

    async execute(tenantId: string, orderId: string, userId: string, to: OrderStatus){
        const order = await this.orderRepository.findById(tenantId, orderId);
        if (!order || !(await canAccessStore(this.tenantRepository, tenantId, userId, order.store_id))) throw orderNotFound();
        assertTransition(order.status, to);

        // El cambio de estado y el paso a "a reembolsar" comparten la misma transaccion.
        await this.unitOfWork.run(async (tx) => {
            const payment = await this.paymentRepository.findOrderPayment(tenantId, orderId, tx);
            if (!payment) throw orderNotFound();

            if (!(await this.orderRepository.changeStatus(tenantId, orderId, order.status, to, userId, tx))) {
                // Another change won the race: answer with the status it left.
                const current = await this.orderRepository.findById(tenantId, orderId, tx);
                if (!current) throw orderNotFound();
                throw invalidStatusTransition(current.status, to, allowedTransitions(current.status));
            }

            if (to === 'cancelada' && payment.payment_status === 'confirmado') {
                if (!(await this.paymentRepository.markToRefund(tenantId, orderId, tx))) {
                    throw invalidPaymentTransition('confirmado', 'a_reembolsar');
                }
            }
        });

        const updated = await this.orderRepository.findById(tenantId, orderId);
        if (!updated) throw orderNotFound();
        return {
            ...updated,
            // Solo al cancelar una orden cobrada se informa cuanto devolver.
            refund_amount: updated.payment.status === 'a_reembolsar' ? updated.total : null,
        };
    }
}
