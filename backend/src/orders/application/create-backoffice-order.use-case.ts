import { Inject, Injectable } from "@nestjs/common";
import { canAccessStore } from "src/tenants/domain/store-access";
import { TENANT_REPOSITORY, type ITenantRepository } from "src/tenants/domain/tenant.repository";
import type { DeliveryInput } from "../domain/order-delivery";
import { storeNotFound } from "../domain/order.errors";
import { ORDER_REPOSITORY, type IOrderRepository } from "../domain/order.repository";
import { placeOrder } from "./place-order";

export interface CreateBackofficeOrderInput extends DeliveryInput {
    store_id: string;
    items: {
        product_id: string; quantity: number;
        options?: { option_id: string; quantity?: number }[];
        children?: { slot_item_id?: string; slot_id?: string; options?: { option_id: string; quantity?: number }[] }[];
    }[];
    customer_name?: string | null;
    note?: string | null;
}

@Injectable()
export class CreateBackofficeOrderUseCase {

    constructor(
        @Inject(ORDER_REPOSITORY)
        private readonly orderRepository: IOrderRepository,
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
    ){}

    async execute(tenantId: string, userId: string, input: CreateBackofficeOrderInput){
        const store = await this.orderRepository.findStoreById(tenantId, input.store_id);
        // 404 uniforme: no se distingue un local inexistente de uno no asignado.
        if (!store || !(await canAccessStore(this.tenantRepository, tenantId, userId, store.store_id))) {
            throw storeNotFound();
        }

        // El origen QR no aplica: se ignora cualquier source_screen_id.
        return placeOrder(
            this.orderRepository, tenantId, store,
            {
                items: input.items, customer_name: input.customer_name, note: input.note, source_screen_id: null,
                delivery_mode: input.delivery_mode, table_number: input.table_number,
                delivery_address: input.delivery_address, delivery_floor: input.delivery_floor, delivery_phone: input.delivery_phone,
            },
            userId,
        );
    }
}
