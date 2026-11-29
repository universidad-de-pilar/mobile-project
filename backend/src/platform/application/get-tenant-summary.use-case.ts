import { Inject, Injectable } from "@nestjs/common";
import { tenantNotFound } from "src/tenants/domain/tenant.errors";
import { PLATFORM_REPOSITORY, type IPlatformRepository, type TenantSummary } from "../domain/platform.repository";

@Injectable()
export class GetTenantSummaryUseCase {

    constructor(
        @Inject(PLATFORM_REPOSITORY)
        private readonly platformRepository: IPlatformRepository,
    ){}

    async execute(tenantId: string): Promise<TenantSummary> {
        const summary = await this.platformRepository.tenantSummary(tenantId);
        if (!summary) throw tenantNotFound();
        return summary;
    }
}
