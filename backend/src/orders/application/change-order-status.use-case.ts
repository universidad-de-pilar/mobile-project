import { Inject, Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import {
    MERCADOPAGO_CHARGE_REPOSITORY,
    type IMercadoPagoChargeRepository,
} from "src/payments/domain/mercadopago-charge.repository";
import { filterMercadoPagoResponse } from "src/payments/domain/mp-response-filter";
import { PAYMENT_REPOSITORY, type IPaymentRepository } from "src/payments/domain/payment.repository";
import { invalidPaymentTransition } from "src/payments/domain/payment-status";
import { MercadoPagoClient, MercadoPagoClientError } from "src/payments/infraestructure/mercadopago-client";
import { MercadoPagoTokenProvider } from "src/payments/infraestructure/mercadopago-token-provider";
import { canAccessStore } from "src/tenants/domain/store-access";
import { TENANT_REPOSITORY, type ITenantRepository } from "src/tenants/domain/tenant.repository";
import { invalidStatusTransition, orderNotFound } from "../domain/order.errors";
import { ORDER_REPOSITORY, type IOrderRepository } from "../domain/order.repository";
import { allowedTransitions, assertTransition, OrderStatus } from "../domain/order-status";

@Injectable()
export class ChangeOrderStatusUseCase {
    private readonly logger = new Logger(ChangeOrderStatusUseCase.name);

    constructor(
        @Inject(ORDER_REPOSITORY)
        private readonly orderRepository: IOrderRepository,
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
        @Inject(PAYMENT_REPOSITORY)
        private readonly paymentRepository: IPaymentRepository,
        @Inject(MERCADOPAGO_CHARGE_REPOSITORY)
        private readonly mpCharges: IMercadoPagoChargeRepository,
        private readonly mercadoPagoClient: MercadoPagoClient,
        private readonly mercadoPagoTokens: MercadoPagoTokenProvider,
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

        // El cobro pendiente en MP se cancela despues del commit; un fallo no revierte la cancelacion (D6).
        if (to === 'cancelada') await this.cancelMercadoPagoCharge(tenantId, orderId);

        const updated = await this.orderRepository.findById(tenantId, orderId);
        if (!updated) throw orderNotFound();
        return {
            ...updated,
            // Solo al cancelar una orden cobrada se informa cuanto devolver.
            refund_amount: updated.payment.status === 'a_reembolsar' ? updated.total : null,
        };
    }

    private async cancelMercadoPagoCharge(tenantId: string, orderId: string): Promise<void> {
        let chargeId: string | null = null;
        try {
            const charge = await this.mpCharges.findByOrderId(orderId);
            if (!charge || charge.status !== 'pendiente' || !charge.mp_order_id) return;
            chargeId = charge.charge_id;

            const accessToken = await this.mercadoPagoTokens.getAccessToken(tenantId);
            const response = await this.mercadoPagoClient.cancelOrder(charge.mp_order_id, accessToken, randomUUID());
            const filtered = filterMercadoPagoResponse(response);
            await this.mpCharges.updateStatus(charge.charge_id, 'cancelado');
            await this.mpCharges.appendEvent({
                charge_id: charge.charge_id,
                event_type: 'cancel',
                mp_status: filtered.mp_status,
                mp_status_detail: filtered.mp_status_detail,
                mp_payment_id: filtered.mp_payment_id,
                mp_response_json: filtered.json,
            });
        } catch (error) {
            if (error instanceof MercadoPagoClientError && error.kind === 'invalid_credentials') {
                await this.mercadoPagoTokens.markDisconnected(tenantId).catch(() => undefined);
            }
            // D8: aunque el cancel falle, queda el evento de auditoria del intento.
            if (chargeId) await this.recordCancelFailure(chargeId, orderId, error);
            // Best-effort: la orden ya quedo cancelada; MP la vence o el webhook la consolida.
            this.logger.warn(`No se pudo cancelar el cobro de Mercado Pago de la orden ${orderId}`);
        }
    }

    private async recordCancelFailure(chargeId: string, orderId: string, error: unknown): Promise<void> {
        const kind = error instanceof MercadoPagoClientError ? error.kind : 'unexpected';
        try {
            await this.mpCharges.appendEvent({
                charge_id: chargeId,
                event_type: 'cancel',
                mp_status: null,
                mp_status_detail: null,
                mp_payment_id: null,
                mp_response_json: { error: kind },
            });
        } catch {
            // La auditoria tampoco puede romper la cancelacion ya confirmada.
            this.logger.warn(`No se pudo auditar el cancel fallido del cobro de la orden ${orderId}`);
        }
    }
}
