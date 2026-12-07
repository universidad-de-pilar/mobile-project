import { Inject, Injectable } from "@nestjs/common";
import { MENU_REPOSITORY, type IMenuRepository } from "../domain/menu.repository";
import { menuNotFound, menuStoreNotFound, StoreHasMenuError, storeHasMenu } from "../domain/menu.errors";
import { GetMenuUseCase } from "./get-menu.use-case";

@Injectable()
export class ReplaceMenuStoresUseCase {

    constructor(
        @Inject(MENU_REPOSITORY)
        private readonly menuRepository: IMenuRepository,
        private readonly getMenu: GetMenuUseCase,
    ){}

    async execute(tenantId: string, menuId: string, storeIds: string[]){
        if (!(await this.menuRepository.findOne(tenantId, menuId))){
            throw menuNotFound();
        }

        const ids = [...new Set(storeIds)];
        const owned = await this.menuRepository.findOwnedStoreIds(tenantId, ids);
        if (owned.length !== ids.length){
            throw menuStoreNotFound();
        }

        let result;
        try {
            result = await this.menuRepository.replaceStores(tenantId, menuId, ids);
        } catch (error) {
            if (error instanceof StoreHasMenuError){
                throw storeHasMenu();
            }
            throw error;
        }
        if (result.status === 'menu_not_found'){
            throw menuNotFound();
        }

        return this.getMenu.execute(tenantId, menuId);
    }
}
