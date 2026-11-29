import { Inject, Injectable } from "@nestjs/common";
import { AUDIT_REPOSITORY, type IAuditRepository } from "src/audit/domain/audit.repository";
import { tenantNotFound, tenantSuspended } from "src/tenants/domain/tenant.errors";
import { TENANT_REPOSITORY, type ITenantRepository, type TenantRow } from "src/tenants/domain/tenant.repository";

@Injectable()
export class StartSupportUseCase {

    constructor(
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
        @Inject(AUDIT_REPOSITORY)
        private readonly auditRepository: IAuditRepository,
    ){}

    // El root entra al backoffice del comercio con su propio token; solo se deja constancia.
    async execute(tenantId: string, actorId: string): Promise<TenantRow> {
        const tenant = await this.tenantRepository.findById(tenantId);
        if (!tenant) throw tenantNotFound();
        // El middleware bloquea al comercio suspendido; aca llega sin tenant resuelto, asi que se repite el control.
        if (!tenant.is_active) throw tenantSuspended();

        await this.auditRepository.record({
            actor_user_id: actorId,
            tenant_id: tenant.tenant_id,
            action: 'support_session_started',
            target: `tenant:${tenant.slug}`,
            metadata: {},
        });
        return tenant;
    }
}
