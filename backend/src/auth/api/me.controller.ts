import { Controller, Get } from '@nestjs/common';
import { CurrentTenant } from 'src/tenants/api/current-tenant.decorator';
import { SkipMembership } from 'src/tenants/api/skip-membership.decorator';
import { Tenant } from 'src/tenants/domain/tenant.entity';
import { GetMeUseCase } from '../application/get-me.use-case';
import { ListMyTenantsUseCase } from '../application/list-my-tenants.use-case';
import { CurrentUserId } from './current-user.decorator';

@Controller('me')
export class MeController {
  constructor(
    private readonly getMe: GetMeUseCase,
    private readonly listMyTenants: ListMyTenantsUseCase,
  ) {}

  @Get()
  me(@CurrentTenant() tenant: Tenant | undefined, @CurrentUserId() userId: string) {
    return this.getMe.execute(tenant, userId);
  }

  // Sin tenant: el usuario lista sus propias membresias antes de elegir uno.
  @Get('tenants')
  @SkipMembership()
  tenants(@CurrentUserId() userId: string) {
    return this.listMyTenants.execute(userId);
  }
}
