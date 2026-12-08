import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { CurrentTenant } from 'src/tenants/api/current-tenant.decorator';
import { Tenant } from 'src/tenants/domain/tenant.entity';
import { CreateMenuUseCase } from '../application/create-menu.use-case';
import { DeleteMenuUseCase } from '../application/delete-menu.use-case';
import { GetMenuUseCase } from '../application/get-menu.use-case';
import { ListMenusUseCase } from '../application/list-menus.use-case';
import { ReplaceMenuItemsUseCase } from '../application/replace-menu-items.use-case';
import { ReplaceMenuStoresUseCase } from '../application/replace-menu-stores.use-case';
import { UpdateMenuUseCase } from '../application/update-menu.use-case';
import { MenuNameDto, ReplaceMenuItemsDto, ReplaceMenuStoresDto } from './dto/menu.dto';

@Controller('menus')
export class MenusController {
  constructor(
    private readonly listMenus: ListMenusUseCase,
    private readonly getMenu: GetMenuUseCase,
    private readonly createMenu: CreateMenuUseCase,
    private readonly updateMenu: UpdateMenuUseCase,
    private readonly deleteMenu: DeleteMenuUseCase,
    private readonly replaceItems: ReplaceMenuItemsUseCase,
    private readonly replaceStores: ReplaceMenuStoresUseCase,
  ) {}

  @Get()
  @RequirePermissions('menus:read')
  list(@CurrentTenant() tenant: Tenant) {
    return this.listMenus.execute(tenant.tenant_id);
  }

  @Post()
  @RequirePermissions('menus:create')
  create(@CurrentTenant() tenant: Tenant, @Body() dto: MenuNameDto) {
    return this.createMenu.execute(tenant.tenant_id, dto.name);
  }

  @Get(':menuId')
  @RequirePermissions('menus:read')
  get(@CurrentTenant() tenant: Tenant, @Param('menuId', ParseUUIDPipe) menuId: string) {
    return this.getMenu.execute(tenant.tenant_id, menuId);
  }

  @Patch(':menuId')
  @RequirePermissions('menus:update')
  update(@CurrentTenant() tenant: Tenant, @Param('menuId', ParseUUIDPipe) menuId: string, @Body() dto: MenuNameDto) {
    return this.updateMenu.execute(tenant.tenant_id, menuId, dto.name);
  }

  @Delete(':menuId')
  @HttpCode(204)
  @RequirePermissions('menus:delete')
  async remove(@CurrentTenant() tenant: Tenant, @Param('menuId', ParseUUIDPipe) menuId: string) {
    await this.deleteMenu.execute(tenant.tenant_id, menuId);
  }

  @Put(':menuId/items')
  @RequirePermissions('menus:update')
  setItems(@CurrentTenant() tenant: Tenant, @Param('menuId', ParseUUIDPipe) menuId: string, @Body() dto: ReplaceMenuItemsDto) {
    const groups = dto.categories.map((group) => ({
      category_id: group.category_id,
      display_name: group.display_name ?? null,
      product_ids: group.product_ids,
    }));
    return this.replaceItems.execute(tenant.tenant_id, menuId, groups);
  }

  @Put(':menuId/stores')
  @RequirePermissions('menus:update')
  setStores(@CurrentTenant() tenant: Tenant, @Param('menuId', ParseUUIDPipe) menuId: string, @Body() dto: ReplaceMenuStoresDto) {
    return this.replaceStores.execute(tenant.tenant_id, menuId, dto.store_ids);
  }
}
