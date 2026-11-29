import { Inject, Injectable } from "@nestjs/common";
import { PLATFORM_REPOSITORY, type IPlatformRepository, type PlatformUser } from "../domain/platform.repository";

@Injectable()
export class ListPlatformUsersUseCase {

    constructor(
        @Inject(PLATFORM_REPOSITORY)
        private readonly platformRepository: IPlatformRepository,
    ){}

    execute(): Promise<PlatformUser[]> {
        return this.platformRepository.listUsers();
    }
}
