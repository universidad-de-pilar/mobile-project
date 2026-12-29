import { Controller, Get, Param, ParseUUIDPipe, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from 'src/auth/api/public.decorator';
import { CurrentTenant } from 'src/tenants/api/current-tenant.decorator';
import { Tenant } from 'src/tenants/domain/tenant.entity';
import { GetOrderTrackingUseCase } from '../application/get-order-tracking.use-case';

@Controller('public/orders')
export class PublicOrderTrackingController {
  constructor(private readonly getOrderTracking: GetOrderTrackingUseCase) {}

  // Ruta publica sin datos personales; no se cachea el estado del pedido.
  @Public()
  @Get(':orderId/tracking')
  get(
    @CurrentTenant() tenant: Tenant,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    return this.getOrderTracking.execute(tenant.tenant_id, orderId);
  }
}
