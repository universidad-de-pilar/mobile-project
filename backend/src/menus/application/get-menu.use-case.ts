import { Inject, Injectable } from "@nestjs/common";
import { MENU_REPOSITORY, type IMenuRepository } from "../domain/menu.repository";
import { menuNotFound } from "../domain/menu.errors";

@Injectable()
export class GetMenuUseCase {

    constructor(
        @Inject(MENU_REPOSITORY)
        private readonly menuRepository: IMenuRepository,
    ){}

    async execute(tenantId: string, menuId: string){
        const menu = await this.menuRepository.findOne(tenantId, menuId);
        if (!menu){
            throw menuNotFound();
        }

        const [items, stores, categories] = await Promise.all([
            this.menuRepository.listItems(tenantId, menuId),
            this.menuRepository.listStores(tenantId, menuId),
            this.menuRepository.listMenuCategories(tenantId, menuId),
        ]);

        return { ...menu, items, stores, categories };
    }
}
