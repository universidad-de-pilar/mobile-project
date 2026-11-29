import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUserId } from 'src/auth/api/current-user.decorator';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { GetTenantSummaryUseCase } from '../application/get-tenant-summary.use-case';
import { StartSupportUseCase } from '../application/start-support.use-case';

@Controller('tenants')
export class TenantsAdminController {
  constructor(
    private readonly getTenantSummary: GetTenantSummaryUseCase,
    private readonly startSupport: StartSupportUseCase,
  ) {}

  @Get(':tenantId/summary')
  @RequirePermissions('tenants:read')
  summary(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.getTenantSummary.execute(tenantId);
  }

  @Post(':tenantId/support')
  @HttpCode(204)
  @RequirePermissions('tenants:update')
  async support(@Param('tenantId', ParseUUIDPipe) tenantId: string, @CurrentUserId() userId: string) {
    await this.startSupport.execute(tenantId, userId);
  }
}
