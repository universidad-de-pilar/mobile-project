import { Inject, Injectable } from "@nestjs/common";
import { MENU_REPOSITORY, type IMenuRepository } from "../domain/menu.repository";
import { menuNotFound } from "../domain/menu.errors";

@Injectable()
export class DeleteMenuUseCase {

    constructor(
        @Inject(MENU_REPOSITORY)
        private readonly menuRepository: IMenuRepository,
    ){}

    // F4-N3: menu_stores y menu_items caen por CASCADE; los locales quedan sin menu (catalogo vacio).
    async execute(tenantId: string, menuId: string){
        if (!(await this.menuRepository.delete(tenantId, menuId))){
            throw menuNotFound();
        }
    }
}
