import { Inject, Injectable } from "@nestjs/common";
import { buildWhatsappParts } from "../domain/whatsapp-message";
import { storeNotFound } from "../domain/order.errors";
import { ORDER_REPOSITORY, type IOrderRepository } from "../domain/order.repository";
import { placeOrder } from "./place-order";

export interface CreateOrderInput {
    items: { product_id: string; quantity: number }[];
    customer_name?: string | null;
    note?: string | null;
    source_screen_id?: string | null;
}

@Injectable()
export class CreateOrderUseCase {

    constructor(
        @Inject(ORDER_REPOSITORY)
        private readonly orderRepository: IOrderRepository,
    ){}

    async execute(tenantId: string, storeSlug: string, input: CreateOrderInput){

        const store = await this.orderRepository.findStoreBySlug(tenantId, storeSlug);
        if (!store){
            throw storeNotFound();
        }

        const order = await placeOrder(this.orderRepository, tenantId, store, input, null);

        return {
            ...order,
            whatsapp_parts: buildWhatsappParts(
                store,
                { order_number: order.order_number, customer_name: order.customer_name, note: order.note, total: order.total },
                order.items,
            ),
        };
    }
}
