import { Inject, Injectable } from "@nestjs/common";
import { ROLE_REPOSITORY, type IRoleRepository } from "src/roles/domain/role.repository";
import { TENANT_REPOSITORY, type ITenantRepository } from "src/tenants/domain/tenant.repository";

@Injectable()
export class ListMyTenantsUseCase {

    constructor(
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
        @Inject(ROLE_REPOSITORY)
        private readonly roleRepository: IRoleRepository,
    ){}

    async execute(userId: string){
        const [tenants, isRoot] = await Promise.all([
            this.tenantRepository.listMemberships(userId),
            this.roleRepository.isRoot(userId),
        ]);

        return { is_root: isRoot, tenants };
    }
}
