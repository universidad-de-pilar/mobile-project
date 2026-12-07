import { Inject, Injectable } from "@nestjs/common";
import { MENU_REPOSITORY, type IMenuRepository } from "../domain/menu.repository";

@Injectable()
export class ListMenusUseCase {

    constructor(
        @Inject(MENU_REPOSITORY)
        private readonly menuRepository: IMenuRepository,
    ){}

    async execute(tenantId: string){
        return this.menuRepository.list(tenantId);
    }
}
