import { Module } from '@nestjs/common';
import { DbModule } from 'src/db/db.module';
import { PaymentsModule } from 'src/payments/payments.module';
import { TenantsModule } from 'src/tenants/tenants.module';
import { OrdersController } from './api/orders.controller';
import { PublicOrdersController } from './api/public-orders.controller';
import { PublicOrderTrackingController } from './api/public-order-tracking.controller';
import { ChangeOrderStatusUseCase } from './application/change-order-status.use-case';
import { CreateBackofficeOrderUseCase } from './application/create-backoffice-order.use-case';
import { CreateOrderUseCase } from './application/create-order.use-case';
import { GetOrderTrackingUseCase } from './application/get-order-tracking.use-case';
import { GetOrderUseCase } from './application/get-order.use-case';
import { ListOrdersUseCase } from './application/list-orders.use-case';
import { ORDER_REPOSITORY } from './domain/order.repository';
import { PostgreOrderRepository } from './infraestructure/postgre-order.repository';

@Module({
  imports: [TenantsModule, PaymentsModule, DbModule],
  controllers: [PublicOrdersController, PublicOrderTrackingController, OrdersController],
  providers: [
    { provide: ORDER_REPOSITORY, useClass: PostgreOrderRepository },
    CreateOrderUseCase,
    CreateBackofficeOrderUseCase,
    ListOrdersUseCase,
    GetOrderTrackingUseCase,
    GetOrderUseCase,
    ChangeOrderStatusUseCase,
  ],
})
export class OrdersModule {}
