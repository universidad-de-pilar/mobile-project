import { Inject, Injectable } from "@nestjs/common";
import { MENU_REPOSITORY, type IMenuRepository } from "../domain/menu.repository";
import { menuNotFound, menuProductNotFound } from "../domain/menu.errors";
import { GetMenuUseCase } from "./get-menu.use-case";

@Injectable()
export class ReplaceMenuItemsUseCase {

    constructor(
        @Inject(MENU_REPOSITORY)
        private readonly menuRepository: IMenuRepository,
        private readonly getMenu: GetMenuUseCase,
    ){}

    async execute(tenantId: string, menuId: string, productIds: string[]){
        if (!(await this.menuRepository.findOne(tenantId, menuId))){
            throw menuNotFound();
        }

        // El tope de 200 lo valida el DTO con @ArrayMaxSize (400).
        // El orden del arreglo es el sort_order; los repetidos se colapsan a la primera aparicion.
        const ids = [...new Set(productIds)];
        const owned = await this.menuRepository.findOwnedProductIds(tenantId, ids);
        if (owned.length !== ids.length){
            throw menuProductNotFound();
        }

        if (!(await this.menuRepository.replaceItems(tenantId, menuId, ids))){
            throw menuNotFound();
        }

        return this.getMenu.execute(tenantId, menuId);
    }
}
