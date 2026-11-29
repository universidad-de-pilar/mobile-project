import { Inject, Injectable } from "@nestjs/common";
import { emptyUpdate } from "src/stores/domain/store.errors";
import { AUDIT_REPOSITORY, type IAuditRepository } from "src/audit/domain/audit.repository";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { tenantNotFound } from "../domain/tenant.errors";
import { TENANT_REPOSITORY, type ITenantRepository, type TenantPatch } from "../domain/tenant.repository";

@Injectable()
export class UpdateTenantUseCase {

    constructor(
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
        @Inject(AUDIT_REPOSITORY)
        private readonly auditRepository: IAuditRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
    ){}

    async execute(tenantId: string, input: TenantPatch, actorId: string){
        const patch: TenantPatch = {};
        if (input.name !== undefined) patch.name = input.name.trim();
        if (input.is_active !== undefined) patch.is_active = input.is_active;
        if (Object.keys(patch).length === 0) throw emptyUpdate();

        return this.unitOfWork.run(async (tx) => {
            const tenant = await this.tenantRepository.update(tenantId, patch, tx);
            if (!tenant) throw tenantNotFound();
            await this.auditRepository.record({
                actor_user_id: actorId,
                tenant_id: tenant.tenant_id,
                action: 'tenant.update',
                target: `tenant:${tenant.slug}`,
                metadata: { changes: patch },
            }, tx);
            return tenant;
        });
    }
}
