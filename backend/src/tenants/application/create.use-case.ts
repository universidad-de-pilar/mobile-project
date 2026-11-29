import { Inject, Injectable } from "@nestjs/common";
import { withSelfOrderUrl } from "src/stores/domain/store-url";
import { AUDIT_REPOSITORY, type IAuditRepository } from "src/audit/domain/audit.repository";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { USER_REPOSITORY, type IUserRepository } from "src/users/domain/user.repository";
import { invalidSlug, userNotFound } from "../domain/tenant.errors";
import { isValidSlug } from "../domain/tenant-slug";
import { TENANT_REPOSITORY, type ITenantRepository } from "../domain/tenant.repository";
import { webOrigin } from "../domain/web-origin";

export interface CreateTenantInput {
    name: string;
    slug: string;
    store: { name: string; slug: string; address?: string };
    owner_email: string;
}

@Injectable()
export class CreateTenantUseCase {

    constructor(
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
        @Inject(USER_REPOSITORY)
        private readonly userRepository: IUserRepository,
        @Inject(AUDIT_REPOSITORY)
        private readonly auditRepository: IAuditRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
    ){}

    async execute(input: CreateTenantInput, actorId: string){
        if (!isValidSlug(input.slug)) throw invalidSlug();

        const owner = await this.userRepository.getByEmail(input.owner_email);
        if (!owner) throw userNotFound();

        // Alta y auditoria en la misma transaccion: si la auditoria falla no queda el tenant.
        const { tenant, store } = await this.unitOfWork.run(async (tx) => {
            const created = await this.tenantRepository.createWithOwner({
                name: input.name.trim(),
                slug: input.slug,
                store: { name: input.store.name.trim(), slug: input.store.slug, address: input.store.address ?? null },
                ownerId: owner.user_id,
            }, tx);
            await this.auditRepository.record({
                actor_user_id: actorId,
                tenant_id: created.tenant.tenant_id,
                action: 'tenant.create',
                target: `tenant:${created.tenant.slug}`,
                metadata: { name: created.tenant.name, slug: created.tenant.slug },
            }, tx);
            return created;
        });

        return { ...tenant, web_origin: webOrigin(tenant.slug), store: withSelfOrderUrl(tenant.slug, store) };
    }
}
