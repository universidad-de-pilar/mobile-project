import { Module } from '@nestjs/common';
import { MenusController } from './api/menus.controller';
import { CreateMenuUseCase } from './application/create-menu.use-case';
import { DeleteMenuUseCase } from './application/delete-menu.use-case';
import { GetMenuUseCase } from './application/get-menu.use-case';
import { ListMenusUseCase } from './application/list-menus.use-case';
import { ReplaceMenuItemsUseCase } from './application/replace-menu-items.use-case';
import { ReplaceMenuStoresUseCase } from './application/replace-menu-stores.use-case';
import { UpdateMenuUseCase } from './application/update-menu.use-case';
import { MENU_REPOSITORY } from './domain/menu.repository';
import { PostgreMenuRepository } from './infraestructure/postgre-menu.repository';

@Module({
  controllers: [MenusController],
  providers: [
    { provide: MENU_REPOSITORY, useClass: PostgreMenuRepository },
    ListMenusUseCase,
    GetMenuUseCase,
    CreateMenuUseCase,
    UpdateMenuUseCase,
    DeleteMenuUseCase,
    ReplaceMenuItemsUseCase,
    ReplaceMenuStoresUseCase,
  ],
})
export class MenusModule {}
