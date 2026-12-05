import { Inject, Injectable, Logger } from "@nestjs/common";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import {
    isMercadoPagoApproved,
    mpStatusToCharge,
    RE_CONSULT_COOLDOWN_MS,
    type MercadoPagoChargeStatus,
} from "../domain/mercadopago-charge";
import {
    MERCADOPAGO_CHARGE_REPOSITORY,
    type IMercadoPagoChargeRepository,
    type MercadoPagoCharge,
} from "../domain/mercadopago-charge.repository";
import { filterMercadoPagoResponse } from "../domain/mp-response-filter";
import { orderNotFound } from "../domain/payment.errors";
import { mercadopagoPaymentTransition, type PaymentMethod, type PaymentStatus } from "../domain/payment-status";
import { PAYMENT_REPOSITORY, type IPaymentRepository } from "../domain/payment.repository";
import { MercadoPagoClient, MercadoPagoClientError } from "../infraestructure/mercadopago-client";
import { MercadoPagoTokenProvider } from "../infraestructure/mercadopago-token-provider";
import { applyMercadoPagoPayment } from "./apply-mercadopago-payment";

export interface PublicPaymentStatus {
    method: PaymentMethod | null;
    status: PaymentStatus | null;
    charge_status: MercadoPagoChargeStatus | null;
}

@Injectable()
export class GetPublicPaymentStatusUseCase {
    private readonly logger = new Logger(GetPublicPaymentStatusUseCase.name);

    constructor(
        @Inject(PAYMENT_REPOSITORY)
        private readonly payments: IPaymentRepository,
        @Inject(MERCADOPAGO_CHARGE_REPOSITORY)
        private readonly charges: IMercadoPagoChargeRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
        private readonly client: MercadoPagoClient,
        private readonly tokenProvider: MercadoPagoTokenProvider,
    ) {}

    async execute(tenantId: string, orderId: string): Promise<PublicPaymentStatus> {
        const payment = await this.payments.findOrderPayment(tenantId, orderId);
        // Orden de otro comercio o inexistente: mismo 404 uniforme.
        if (!payment) throw orderNotFound();

        let status = payment.payment_status;
        let charge = await this.charges.findByOrderId(orderId);
        if (payment.payment_method === "mercadopago" && charge?.status === "pendiente" && charge.mp_order_id) {
            // D2: el UPDATE condicional es el permiso para re-consultar; dos requests no lo hacen a la vez.
            let claimed = false;
            try {
                claimed = await this.charges.tryClaimReConsult(charge.charge_id, RE_CONSULT_COOLDOWN_MS);
            } catch (error) {
                this.logger.warn(`No se pudo tomar el turno de re-consulta del cobro ${charge.charge_id}: ${this.describe(error)}`);
            }
            if (claimed) {
                const refreshed = await this.refresh(tenantId, charge);
                charge = refreshed.charge;
                // La re-consulta pudo aprobar el pago: se devuelve ya el estado que dejo la transicion.
                if (refreshed.approved) status = mercadopagoPaymentTransition(payment.status, true) ?? status;
            }
        }

        return {
            method: payment.payment_method,
            status,
            charge_status: this.effectiveChargeStatus(charge),
        };
    }

    // D3/P6: un checkout pendiente con expires_at pasado se muestra vencido en lectura, sin escribir.
    private effectiveChargeStatus(charge: MercadoPagoCharge | null): MercadoPagoChargeStatus | null {
        if (!charge) return null;
        if (charge.status === "pendiente" && charge.expires_at && new Date(charge.expires_at).getTime() <= Date.now()) {
            return "vencido";
        }
        return charge.status;
    }

    private async refresh(
        tenantId: string,
        charge: MercadoPagoCharge,
    ): Promise<{ charge: MercadoPagoCharge; approved: boolean }> {
        let accessToken: string;
        try {
            accessToken = await this.tokenProvider.getAccessToken(tenantId);
        } catch {
            return { charge, approved: false };
        }

        let order: Record<string, unknown>;
        try {
            order = await this.client.getOrder(charge.mp_order_id!, accessToken);
        } catch (error) {
            if (error instanceof MercadoPagoClientError && error.kind === "invalid_credentials") {
                await this.tokenProvider.markDisconnected(tenantId).catch(() => undefined);
            }
            this.logger.warn(`No se pudo re-consultar el estado del cobro de la orden ${charge.order_id}`);
            return { charge, approved: false };
        }

        // Si la orden no es la nuestra, se devuelve el estado local sin tocarlo.
        if (String(order.external_reference) !== charge.order_id) return { charge, approved: false };

        const filtered = filterMercadoPagoResponse(order);
        // D6: el polling no se rompe por un fallo de auditoria; se devuelve el estado local.
        try {
            await this.charges.appendEvent({
                charge_id: charge.charge_id,
                event_type: "status_poll",
                mp_status: filtered.mp_status,
                mp_status_detail: filtered.mp_status_detail,
                mp_payment_id: filtered.mp_payment_id,
                mp_response_json: filtered.json,
            });
        } catch (error) {
            this.logger.error(`No se pudo auditar el estado del cobro ${charge.charge_id}: ${this.describe(error)}`);
        }

        const approved = isMercadoPagoApproved(filtered.mp_status);
        let nextCharge = charge;
        if (approved) {
            await applyMercadoPagoPayment(this.payments, this.unitOfWork, tenantId, charge.order_id, true);
            if (await this.updateStatusBestEffort(charge.charge_id, "pagado")) nextCharge = { ...charge, status: "pagado" };
        } else {
            const status = mpStatusToCharge(filtered.mp_status, filtered.mp_status_detail);
            if (status && await this.updateStatusBestEffort(charge.charge_id, status)) {
                nextCharge = { ...charge, status };
            }
        }

        try {
            return { charge: (await this.charges.findByOrderId(charge.order_id)) ?? nextCharge, approved };
        } catch (error) {
            this.logger.error(`No se pudo releer el cobro ${charge.charge_id}: ${this.describe(error)}`);
            return { charge: nextCharge, approved };
        }
    }

    private async updateStatusBestEffort(chargeId: string, status: MercadoPagoChargeStatus): Promise<boolean> {
        try {
            return await this.charges.updateStatus(chargeId, status);
        } catch (error) {
            this.logger.error(`No se pudo actualizar el estado del cobro ${chargeId}: ${this.describe(error)}`);
            return false;
        }
    }

    // Nunca se loguean tokens, secretos ni cuerpos de MP.
    private describe(error: unknown): string {
        return error instanceof Error ? error.name : "error desconocido";
    }
}
