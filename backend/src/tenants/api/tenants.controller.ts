import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentUserId } from 'src/auth/api/current-user.decorator';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { CreateTenantUseCase } from '../application/create.use-case';
import { GetAllTenantsUseCase } from '../application/get-all.use-case';
import { SetTenantActiveUseCase } from '../application/set-active.use-case';
import { SetTenantLicenseUseCase } from '../application/set-license.use-case';
import { UpdateTenantUseCase } from '../application/update.use-case';
import { CreateTenantDto, TenantLicenseDto, UpdateTenantDto } from './dto/tenant.dto';

@Controller('tenants')
export class TenantsController {
  constructor(
    private readonly getAllTenants: GetAllTenantsUseCase,
    private readonly createTenant: CreateTenantUseCase,
    private readonly updateTenant: UpdateTenantUseCase,
    private readonly setTenantActive: SetTenantActiveUseCase,
    private readonly setTenantLicense: SetTenantLicenseUseCase,
  ) {}

  @Get()
  @RequirePermissions('tenants:read')
  list() {
    return this.getAllTenants.execute();
  }

  @Post()
  @RequirePermissions('tenants:create')
  create(@Body() dto: CreateTenantDto, @CurrentUserId() userId: string) {
    return this.createTenant.execute(dto, userId);
  }

  @Patch(':tenantId')
  @RequirePermissions('tenants:update')
  update(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() dto: UpdateTenantDto, @CurrentUserId() userId: string) {
    return this.updateTenant.execute(tenantId, dto, userId);
  }

  @Post(':tenantId/suspend')
  @HttpCode(200)
  @RequirePermissions('tenants:update')
  suspend(@Param('tenantId', ParseUUIDPipe) tenantId: string, @CurrentUserId() userId: string) {
    return this.setTenantActive.execute(tenantId, false, userId);
  }

  @Post(':tenantId/reactivate')
  @HttpCode(200)
  @RequirePermissions('tenants:update')
  reactivate(@Param('tenantId', ParseUUIDPipe) tenantId: string, @CurrentUserId() userId: string) {
    return this.setTenantActive.execute(tenantId, true, userId);
  }

  @Post(':tenantId/license')
  @HttpCode(200)
  @RequirePermissions('tenants:update')
  setLicense(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() dto: TenantLicenseDto, @CurrentUserId() userId: string) {
    return this.setTenantLicense.execute(tenantId, dto, userId);
  }
}
