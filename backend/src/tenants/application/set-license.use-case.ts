import { Inject, Injectable } from "@nestjs/common";
import { AUDIT_REPOSITORY, type IAuditRepository } from "src/audit/domain/audit.repository";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { nextTenantLicense, type LicenseActionType, type LicenseChange } from "../domain/license";
import { tenantNotFound } from "../domain/tenant.errors";
import { TENANT_REPOSITORY, type ITenantRepository } from "../domain/tenant.repository";

export interface SetTenantLicenseInput {
    action: LicenseActionType;
    days?: number;
    expires_at?: string;
}

function toLicenseChange(input: SetTenantLicenseInput): LicenseChange {
    if (input.action === 'set_date') return { action: 'set_date', expires_at: new Date(input.expires_at as string) };
    if (input.action === 'month') return { action: 'month' };
    return { action: input.action, days: input.days as number };
}

@Injectable()
export class SetTenantLicenseUseCase {

    constructor(
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
        @Inject(AUDIT_REPOSITORY)
        private readonly auditRepository: IAuditRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
    ){}

    // `now` inyectable para que el vencimiento sea testeable.
    async execute(tenantId: string, input: SetTenantLicenseInput, actorId: string, now: Date = new Date()) {
        return this.unitOfWork.run(async (tx) => {
            const current = await this.tenantRepository.findByIdForUpdate(tenantId, tx);
            if (!current) throw tenantNotFound();

            const change = toLicenseChange(input);
            const next = nextTenantLicense(
                { license_type: current.license_type, license_expires_at: current.license_expires_at },
                change,
                now,
            );
            const tenant = await this.tenantRepository.updateLicense(tenantId, next, tx);
            if (!tenant) throw tenantNotFound();

            const metadata: Record<string, unknown> = {
                action: input.action,
                ...(input.action === 'demo' || input.action === 'extend' ? { days: input.days } : {}),
                previous: { license_type: current.license_type, license_expires_at: current.license_expires_at },
                next: { license_type: next.license_type, license_expires_at: next.license_expires_at },
            };
            await this.auditRepository.record({
                actor_user_id: actorId,
                tenant_id: tenant.tenant_id,
                action: 'tenant.license',
                target: `tenant:${tenant.slug}`,
                metadata,
            }, tx);
            return tenant;
        });
    }
}
