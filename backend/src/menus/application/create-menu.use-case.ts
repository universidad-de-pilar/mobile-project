import { Inject, Injectable } from "@nestjs/common";
import { MENU_REPOSITORY, type IMenuRepository } from "../domain/menu.repository";

@Injectable()
export class CreateMenuUseCase {

    constructor(
        @Inject(MENU_REPOSITORY)
        private readonly menuRepository: IMenuRepository,
    ){}

    async execute(tenantId: string, name: string){
        return this.menuRepository.create(tenantId, name.trim());
    }
}
