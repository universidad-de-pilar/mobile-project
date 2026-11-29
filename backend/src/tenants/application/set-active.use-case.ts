import { Inject, Injectable } from "@nestjs/common";
import { AUDIT_REPOSITORY, type IAuditRepository } from "src/audit/domain/audit.repository";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { tenantNotFound } from "../domain/tenant.errors";
import { TENANT_REPOSITORY, type ITenantRepository } from "../domain/tenant.repository";

@Injectable()
export class SetTenantActiveUseCase {

    constructor(
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
        @Inject(AUDIT_REPOSITORY)
        private readonly auditRepository: IAuditRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
    ){}

    async execute(tenantId: string, isActive: boolean, actorId: string){
        return this.unitOfWork.run(async (tx) => {
            const tenant = await this.tenantRepository.update(tenantId, { is_active: isActive }, tx);
            if (!tenant) throw tenantNotFound();
            await this.auditRepository.record({
                actor_user_id: actorId,
                tenant_id: tenant.tenant_id,
                action: isActive ? 'tenant.reactivate' : 'tenant.suspend',
                target: `tenant:${tenant.slug}`,
                metadata: {},
            }, tx);
            return tenant;
        });
    }
}
