import { Inject, Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { webOrigin } from "src/tenants/domain/web-origin";
import { CHECKOUT_EXPIRATION_MS } from "../domain/mercadopago-charge";
import { filterMercadoPagoResponse } from "../domain/mp-response-filter";
import {
    MERCADOPAGO_CHARGE_REPOSITORY,
    type IMercadoPagoChargeRepository,
} from "../domain/mercadopago-charge.repository";
import {
    MercadoPagoClient,
    MercadoPagoClientError,
    type MercadoPagoCreateOrderInput,
} from "../infraestructure/mercadopago-client";
import { MercadoPagoTokenProvider } from "../infraestructure/mercadopago-token-provider";

export interface CheckoutOrder {
    order_id: string;
    order_number: number;
    total: string;
}

export interface CheckoutStore {
    store_id: string;
    slug: string;
}

// Alta del cobro online: la orden ya quedo registrada; un fallo de MP no la revierte (D5).
@Injectable()
export class CreateMercadoPagoCheckoutUseCase {
    private readonly logger = new Logger(CreateMercadoPagoCheckoutUseCase.name);

    constructor(
        @Inject(MERCADOPAGO_CHARGE_REPOSITORY)
        private readonly charges: IMercadoPagoChargeRepository,
        private readonly client: MercadoPagoClient,
        private readonly tokenProvider: MercadoPagoTokenProvider,
    ) {}

    async execute(tenantId: string, tenantSlug: string, store: CheckoutStore, order: CheckoutOrder): Promise<string | null> {
        const chargeId = randomUUID();

        try {
            // C1: el cobro se inserta antes de llamar a MP; mp_order_id y checkout_url quedan NULL.
            await this.charges.insert({
                charge_id: chargeId,
                tenant_id: tenantId,
                order_id: order.order_id,
                store_id: store.store_id,
                type: "online",
            });
        } catch (error) {
            this.logger.error(`No se pudo registrar el cobro de la orden ${order.order_id}: ${this.describe(error)}`);
            return null;
        }

        let accessToken: string;
        try {
            accessToken = await this.tokenProvider.getAccessToken(tenantId);
        } catch (error) {
            await this.fail(chargeId, order.order_id, "not_connected");
            return null;
        }

        const doneUrl = `${webOrigin(tenantSlug)}/${store.slug}/done`;
        const input: MercadoPagoCreateOrderInput = {
            type: "online",
            processing_mode: "manual",
            external_reference: order.order_id,
            total_amount: order.total,
            expiration_time: "PT30M",
            // C4: un unico item para que total_amount siempre coincida con la suma de items.
            items: [{ title: `Pedido #${order.order_number}`, unit_price: order.total, quantity: 1 }],
            config: {
                online: {
                    success_url: doneUrl,
                    failure_url: doneUrl,
                    pending_url: doneUrl,
                    auto_return: "all",
                },
            },
        };

        try {
            const response = await this.client.createOrder(input, accessToken, chargeId);
            const mpOrderId = typeof response.id === "string" ? response.id : null;
            const checkoutUrl = typeof response.checkout_url === "string" ? response.checkout_url : null;
            if (!mpOrderId || !checkoutUrl) throw new Error("respuesta de alta sin id o checkout_url");

            await this.charges.complete(chargeId, mpOrderId, checkoutUrl, new Date(Date.now() + CHECKOUT_EXPIRATION_MS));
            await this.record(chargeId, "create", filterMercadoPagoResponse(response));
            return checkoutUrl;
        } catch (error) {
            if (error instanceof MercadoPagoClientError) {
                await this.failWithKind(chargeId, order.order_id, error.kind, tenantId);
                return null;
            }
            this.logger.error(`Alta de Mercado Pago con respuesta inesperada en la orden ${order.order_id}: ${this.describe(error)}`);
            await this.fail(chargeId, order.order_id, "unexpected");
            return null;
        }
    }

    private async failWithKind(
        chargeId: string,
        orderId: string,
        kind: MercadoPagoClientError["kind"],
        tenantId: string,
    ): Promise<void> {
        if (kind === "invalid_credentials") {
            // Un 401 al crear deja la conexion en disconnected para que el backoffice avise (P8).
            await this.tokenProvider.markDisconnected(tenantId).catch(() => undefined);
            this.logger.error(`Mercado Pago rechazo el token al crear el cobro de la orden ${orderId}`);
        } else if (kind === "configuration") {
            // 4xx de configuracion no se enmascara como caida de red (riesgo F2).
            this.logger.error(`Mercado Pago respondio un error de configuracion al crear el cobro de la orden ${orderId}`);
        } else {
            this.logger.warn(`Mercado Pago no disponible al crear el cobro de la orden ${orderId}`);
        }
        await this.fail(chargeId, orderId, kind);
    }

    private async fail(chargeId: string, orderId: string, kind: string): Promise<void> {
        try {
            await this.charges.markFailed(chargeId);
        } catch (error) {
            this.logger.error(`No se pudo marcar fallido el cobro de la orden ${orderId}: ${this.describe(error)}`);
        }
        await this.record(chargeId, "create", {
            json: { error: kind },
            mp_status: null,
            mp_status_detail: null,
            mp_payment_id: null,
        });
    }

    private async record(
        chargeId: string,
        eventType: "create",
        filtered: ReturnType<typeof filterMercadoPagoResponse>,
    ): Promise<void> {
        try {
            await this.charges.appendEvent({
                charge_id: chargeId,
                event_type: eventType,
                mp_status: filtered.mp_status,
                mp_status_detail: filtered.mp_status_detail,
                mp_payment_id: filtered.mp_payment_id,
                mp_response_json: filtered.json,
            });
        } catch (error) {
            // La auditoria no debe romper el alta: el cobro ya existe y el cliente puede pagar.
            this.logger.error(`No se pudo auditar el evento create del cobro ${chargeId}: ${this.describe(error)}`);
        }
    }

    // Nunca se loguean tokens, secretos ni cuerpos de MP.
    private describe(error: unknown): string {
        return error instanceof Error ? error.name : "error desconocido";
    }
}
