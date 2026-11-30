import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUserId } from 'src/auth/api/current-user.decorator';
import { ConfirmCashPaymentUseCase } from 'src/payments/application/confirm-cash-payment.use-case';
import { RefundPaymentUseCase } from 'src/payments/application/refund-payment.use-case';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { CurrentTenant } from 'src/tenants/api/current-tenant.decorator';
import { Tenant } from 'src/tenants/domain/tenant.entity';
import { ChangeOrderStatusUseCase } from '../application/change-order-status.use-case';
import { CreateBackofficeOrderUseCase } from '../application/create-backoffice-order.use-case';
import { GetOrderUseCase } from '../application/get-order.use-case';
import { ListOrdersUseCase } from '../application/list-orders.use-case';
import { CreateBackofficeOrderDto } from './dto/create-order.dto';
import { ChangeOrderStatusDto, ListOrdersQueryDto } from './dto/order-admin.dto';

@Controller('orders')
export class OrdersController {
  constructor(
    private readonly createBackofficeOrder: CreateBackofficeOrderUseCase,
    private readonly listOrders: ListOrdersUseCase,
    private readonly getOrder: GetOrderUseCase,
    private readonly changeOrderStatus: ChangeOrderStatusUseCase,
    private readonly confirmCashPayment: ConfirmCashPaymentUseCase,
    private readonly refundPayment: RefundPaymentUseCase,
  ) {}

  @Post()
  @RequirePermissions('orders:create')
  create(@CurrentTenant() tenant: Tenant, @CurrentUserId() userId: string, @Body() dto: CreateBackofficeOrderDto) {
    return this.createBackofficeOrder.execute(tenant.tenant_id, userId, dto);
  }

  @Get()
  @RequirePermissions('orders:read')
  list(@CurrentTenant() tenant: Tenant, @CurrentUserId() userId: string, @Query() query: ListOrdersQueryDto) {
    return this.listOrders.execute(tenant.tenant_id, query, userId);
  }

  @Get(':orderId')
  @RequirePermissions('orders:read')
  get(@CurrentTenant() tenant: Tenant, @CurrentUserId() userId: string, @Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.getOrder.execute(tenant.tenant_id, orderId, userId);
  }

  @Patch(':orderId/status')
  @RequirePermissions('orders:update')
  changeStatus(
    @CurrentTenant() tenant: Tenant,
    @CurrentUserId() userId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: ChangeOrderStatusDto,
  ) {
    return this.changeOrderStatus.execute(tenant.tenant_id, orderId, userId, dto.status);
  }

  @Post(':orderId/payment/cash')
  @HttpCode(200)
  @RequirePermissions('orders:update')
  async cash(
    @CurrentTenant() tenant: Tenant,
    @CurrentUserId() userId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    await this.confirmCashPayment.execute(tenant.tenant_id, orderId, userId);
    return this.getOrder.execute(tenant.tenant_id, orderId, userId);
  }

  @Post(':orderId/payment/refund')
  @HttpCode(200)
  @RequirePermissions('orders:update')
  async refund(
    @CurrentTenant() tenant: Tenant,
    @CurrentUserId() userId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    await this.refundPayment.execute(tenant.tenant_id, orderId, userId);
    return this.getOrder.execute(tenant.tenant_id, orderId, userId);
  }
}
