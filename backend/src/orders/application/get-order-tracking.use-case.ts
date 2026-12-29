import { Inject, Injectable } from "@nestjs/common";
import { orderNotFound } from "../domain/order.errors";
import { ORDER_REPOSITORY, type IOrderRepository, type OrderTracking } from "../domain/order.repository";

@Injectable()
export class GetOrderTrackingUseCase {

    constructor(
        @Inject(ORDER_REPOSITORY)
        private readonly orderRepository: IOrderRepository,
    ) {}

    async execute(tenantId: string, orderId: string): Promise<OrderTracking> {
        const tracking = await this.orderRepository.findTracking(tenantId, orderId);
        if (!tracking) throw orderNotFound();
        return tracking;
    }
}
