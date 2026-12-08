import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { CurrentTenant } from 'src/tenants/api/current-tenant.decorator';
import { Tenant } from 'src/tenants/domain/tenant.entity';
import { CreateOptionGroupUseCase } from '../application/create-option-group.use-case';
import { DeleteOptionGroupUseCase } from '../application/delete-option-group.use-case';
import { GetOptionGroupUseCase } from '../application/get-option-group.use-case';
import { ListOptionGroupsUseCase } from '../application/list-option-groups.use-case';
import { UpdateOptionGroupUseCase } from '../application/update-option-group.use-case';
import { OptionGroupBodyDto } from './dto/option-group.dto';

@Controller('option-groups')
export class OptionGroupsController {
  constructor(
    private readonly listOptionGroups: ListOptionGroupsUseCase,
    private readonly getOptionGroup: GetOptionGroupUseCase,
    private readonly createOptionGroup: CreateOptionGroupUseCase,
    private readonly updateOptionGroup: UpdateOptionGroupUseCase,
    private readonly deleteOptionGroup: DeleteOptionGroupUseCase,
  ) {}

  @Get()
  @RequirePermissions('option_groups:read')
  list(@CurrentTenant() tenant: Tenant) {
    return this.listOptionGroups.execute(tenant.tenant_id);
  }

  @Post()
  @RequirePermissions('option_groups:create')
  create(@CurrentTenant() tenant: Tenant, @Body() dto: OptionGroupBodyDto) {
    return this.createOptionGroup.execute(tenant.tenant_id, dto);
  }

  @Get(':groupId')
  @RequirePermissions('option_groups:read')
  get(
    @CurrentTenant() tenant: Tenant,
    @Param('groupId', ParseUUIDPipe) groupId: string,
  ) {
    return this.getOptionGroup.execute(tenant.tenant_id, groupId);
  }

  @Patch(':groupId')
  @RequirePermissions('option_groups:update')
  update(
    @CurrentTenant() tenant: Tenant,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() dto: OptionGroupBodyDto,
  ) {
    return this.updateOptionGroup.execute(tenant.tenant_id, groupId, dto);
  }

  @Delete(':groupId')
  @HttpCode(204)
  @RequirePermissions('option_groups:delete')
  async remove(
    @CurrentTenant() tenant: Tenant,
    @Param('groupId', ParseUUIDPipe) groupId: string,
  ) {
    await this.deleteOptionGroup.execute(tenant.tenant_id, groupId);
  }
}
