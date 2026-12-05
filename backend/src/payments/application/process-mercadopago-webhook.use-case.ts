import { Inject, Injectable, InternalServerErrorException, Logger, UnauthorizedException } from "@nestjs/common";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { isMercadoPagoApproved, mpStatusToCharge } from "../domain/mercadopago-charge";
import {
    MERCADOPAGO_CHARGE_REPOSITORY,
    type IMercadoPagoChargeRepository,
} from "../domain/mercadopago-charge.repository";
import { PAYMENT_REPOSITORY, type IPaymentRepository } from "../domain/payment.repository";
import { filterMercadoPagoResponse } from "../domain/mp-response-filter";
import { verifyWebhookSignature } from "../domain/webhook-signature";
import { MercadoPagoClient, MercadoPagoClientError } from "../infraestructure/mercadopago-client";
import { MercadoPagoTokenProvider } from "../infraestructure/mercadopago-token-provider";
import { applyMercadoPagoPayment } from "./apply-mercadopago-payment";

export interface MercadoPagoWebhookInput {
    type: string | null;
    dataId: string | null;
    requestId: string | null;
    signature: string | null;
}

const invalidSignature = () =>
    new UnauthorizedException({
        statusCode: 401,
        message: "Firma del webhook inválida",
        error: "Unauthorized",
        code: "INVALID_WEBHOOK_SIGNATURE",
    });

const webhookFailure = () =>
    new InternalServerErrorException({
        statusCode: 500,
        message: "No se pudo procesar la notificación de Mercado Pago",
        error: "Internal Server Error",
        code: "MERCADOPAGO_WEBHOOK_FAILED",
    });

// Sincronico y por debajo de los 22 s: re-consulta a MP y UPDATE condicional (E3-7).
@Injectable()
export class ProcessMercadoPagoWebhookUseCase {
    private readonly logger = new Logger(ProcessMercadoPagoWebhookUseCase.name);

    constructor(
        @Inject(MERCADOPAGO_CHARGE_REPOSITORY)
        private readonly charges: IMercadoPagoChargeRepository,
        @Inject(PAYMENT_REPOSITORY)
        private readonly payments: IPaymentRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
        private readonly client: MercadoPagoClient,
        private readonly tokenProvider: MercadoPagoTokenProvider,
    ) {}

    async execute(input: MercadoPagoWebhookInput): Promise<void> {
        // Solo las notificaciones de tipo order traen data.id de una orden; el resto se ignora con 200.
        if (input.type !== "order" || !input.dataId) return;

        const charge = await this.charges.findByMpOrderId(input.dataId);
        // Orden ajena o no creada por el sistema: 200 para que MP no reintente (nunca se confia en el payload).
        if (!charge) return;

        let secret: string | null;
        try {
            secret = await this.tokenProvider.getWebhookSecret(charge.tenant_id);
        } catch {
            this.logger.error(`Webhook sin configuracion de cifrado para el comercio ${charge.tenant_id}`);
            throw webhookFailure();
        }
        if (!secret) {
            this.logger.error(`Webhook sin secreto cargado para el comercio ${charge.tenant_id}`);
            throw webhookFailure();
        }

        if (!verifyWebhookSignature({
            secret,
            dataId: input.dataId,
            requestId: input.requestId,
            signature: input.signature,
        })) {
            throw invalidSignature();
        }

        let accessToken: string;
        try {
            accessToken = await this.tokenProvider.getAccessToken(charge.tenant_id);
        } catch {
            this.logger.error(`Webhook sin conexion valida con Mercado Pago para el comercio ${charge.tenant_id}`);
            throw webhookFailure();
        }

        // El GET usa el id original (sin pasarlo a minusculas), como exige la API de MP.
        let order: Record<string, unknown>;
        try {
            order = await this.client.getOrder(input.dataId, accessToken);
        } catch (error) {
            if (error instanceof MercadoPagoClientError && error.kind === "invalid_credentials") {
                await this.tokenProvider.markDisconnected(charge.tenant_id).catch(() => undefined);
            }
            this.logger.error(`Fallo la re-consulta del webhook de la orden ${charge.order_id}`);
            throw webhookFailure();
        }

        // Defensa en profundidad: la orden re-consultada tiene que ser la nuestra y de la cuenta conectada.
        if (String(order.external_reference) !== charge.order_id) return;
        const mpUserId = await this.tokenProvider.getMpUserId(charge.tenant_id);
        if (order.user_id != null && mpUserId !== null && String(order.user_id) !== mpUserId) return;

        const filtered = filterMercadoPagoResponse(order);
        await this.charges.appendEvent({
            charge_id: charge.charge_id,
            event_type: "webhook",
            mp_status: filtered.mp_status,
            mp_status_detail: filtered.mp_status_detail,
            mp_payment_id: filtered.mp_payment_id,
            mp_response_json: filtered.json,
        });

        const approved = isMercadoPagoApproved(filtered.mp_status);
        if (approved) {
            await applyMercadoPagoPayment(this.payments, this.unitOfWork, charge.tenant_id, charge.order_id, true);
            await this.charges.updateStatus(charge.charge_id, "pagado");
            return;
        }

        // canceled/expired/failed actualizan el cobro; created/processing/action_required lo dejan pendiente.
        const chargeStatus = mpStatusToCharge(filtered.mp_status, filtered.mp_status_detail);
        if (chargeStatus) await this.charges.updateStatus(charge.charge_id, chargeStatus);
    }
}
