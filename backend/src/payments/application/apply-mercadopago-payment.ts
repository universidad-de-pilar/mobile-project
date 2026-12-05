import type { IUnitOfWork } from "src/db/unit-of-work";
import type { IPaymentRepository } from "../domain/payment.repository";
import { mercadopagoPaymentTransition } from "../domain/payment-status";

// Confirmacion o reembolso pendiente tras un pago aprobado; el UPDATE condicional la hace idempotente.
export async function applyMercadoPagoPayment(
    payments: IPaymentRepository,
    unitOfWork: IUnitOfWork,
    tenantId: string,
    orderId: string,
    approved: boolean,
): Promise<void> {
    if (!approved) return;
    await unitOfWork.run(async (tx) => {
        const state = await payments.findOrderPayment(tenantId, orderId, tx);
        if (!state || state.payment_status !== "pendiente") return;

        const target = mercadopagoPaymentTransition(state.status, approved);
        if (target === "confirmado") await payments.confirmMercadoPago(tenantId, orderId, tx);
        if (target === "a_reembolsar") await payments.markLateToRefund(tenantId, orderId, tx);
    });
}
