import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUserId } from 'src/auth/api/current-user.decorator';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { CurrentTenant } from 'src/tenants/api/current-tenant.decorator';
import { Tenant } from 'src/tenants/domain/tenant.entity';
import { GetSalesMetricsUseCase } from '../application/get-sales-metrics.use-case';
import { SalesMetricsQueryDto } from './dto/sales-metrics-query.dto';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly getSalesMetrics: GetSalesMetricsUseCase) {}

  @Get('orders')
  @RequirePermissions('metrics:read')
  orders(@CurrentTenant() tenant: Tenant, @CurrentUserId() userId: string, @Query() query: SalesMetricsQueryDto) {
    return this.getSalesMetrics.execute(tenant.tenant_id, query, userId);
  }
}
