import { Inject, Injectable } from "@nestjs/common";
import { CreateMercadoPagoCheckoutUseCase } from "src/payments/application/create-mercadopago-checkout.use-case";
import { GetOfferedPaymentMethodsUseCase } from "src/payments/application/get-offered-payment-methods.use-case";
import { paymentMethodNotOffered, paymentMethodRequired } from "src/payments/domain/payment.errors";
import type { PaymentMethod } from "src/payments/domain/payment-status";
import { webOrigin } from "src/tenants/domain/web-origin";
import { resolveOrderDelivery, type DeliveryInput } from "../domain/order-delivery";
import { buildWhatsappParts } from "../domain/whatsapp-message";
import { storeNotFound } from "../domain/order.errors";
import { ORDER_REPOSITORY, type IOrderRepository } from "../domain/order.repository";
import { placeOrder } from "./place-order";

export interface CreateOrderInput extends DeliveryInput {
    items: {
        product_id: string; quantity: number;
        options?: { option_id: string; quantity?: number }[];
        children?: { slot_item_id?: string; slot_id?: string; options?: { option_id: string; quantity?: number }[] }[];
    }[];
    customer_name?: string | null;
    note?: string | null;
    source_screen_id?: string | null;
    payment_method?: PaymentMethod;
}

@Injectable()
export class CreateOrderUseCase {

    constructor(
        @Inject(ORDER_REPOSITORY)
        private readonly orderRepository: IOrderRepository,
        private readonly getOfferedPaymentMethods: GetOfferedPaymentMethodsUseCase,
        private readonly createMercadopagoCheckout: CreateMercadoPagoCheckoutUseCase,
    ){}

    async execute(tenantId: string, storeSlug: string, input: CreateOrderInput, tenantSlug?: string){

        const store = await this.orderRepository.findStoreBySlug(tenantId, storeSlug);
        if (!store){
            throw storeNotFound();
        }

        const offered = await this.getOfferedPaymentMethods.execute(tenantId);
        // Sin medios ofrecidos la orden se registra igual, sin medio y con pago pendiente (P1).
        let paymentMethod: PaymentMethod | null;
        if (offered.length === 0) {
            paymentMethod = null;
        } else {
            paymentMethod = input.payment_method ?? (offered.length === 1 ? offered[0] : null);
            if (!paymentMethod) throw paymentMethodRequired();
            if (!offered.includes(paymentMethod)) throw paymentMethodNotOffered(paymentMethod);
        }

        const order = await placeOrder(
            this.orderRepository, tenantId, store, { ...input, payment_method: paymentMethod }, null, undefined, true,
        );
        const delivery = resolveOrderDelivery(store, input);
        const trackingUrl = tenantSlug ? `${webOrigin(tenantSlug)}/${store.slug}/pedido/${order.order_id}` : null;

        // La orden ya quedo registrada: si MP falla, se cobra en el local y checkout_url es null (D5).
        const checkoutUrl = paymentMethod === "mercadopago" && tenantSlug
            ? await this.createMercadopagoCheckout.execute(tenantId, tenantSlug, store, order)
            : null;

        return {
            ...order,
            tracking_url: trackingUrl,
            checkout_url: checkoutUrl,
            whatsapp_parts: buildWhatsappParts(
                store,
                {
                    order_number: order.order_number, customer_name: order.customer_name, note: order.note, total: order.total,
                    payment_method: order.payment.method,
                    delivery_mode: order.delivery_mode, table_number: order.table_number,
                    delivery: delivery.delivery_address !== null
                        ? { address: delivery.delivery_address, floor: delivery.delivery_floor, phone: delivery.delivery_phone! }
                        : null,
                    shipping_amount: order.shipping_amount,
                    tracking_url: trackingUrl,
                },
                order.items,
            ),
        };
    }
}
