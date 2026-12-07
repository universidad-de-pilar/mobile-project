import { Inject, Injectable } from "@nestjs/common";
import { MENU_REPOSITORY, type IMenuRepository } from "../domain/menu.repository";
import { menuNotFound } from "../domain/menu.errors";

@Injectable()
export class UpdateMenuUseCase {

    constructor(
        @Inject(MENU_REPOSITORY)
        private readonly menuRepository: IMenuRepository,
    ){}

    async execute(tenantId: string, menuId: string, name: string){
        const menu = await this.menuRepository.rename(tenantId, menuId, name.trim());
        if (!menu){
            throw menuNotFound();
        }
        return menu;
    }
}
