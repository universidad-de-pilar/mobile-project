import { Inject, Injectable } from "@nestjs/common";
import { AUDIT_REPOSITORY, type AuditPage, type AuditQuery, type IAuditRepository } from "../domain/audit.repository";

@Injectable()
export class ListAuditUseCase {

    constructor(
        @Inject(AUDIT_REPOSITORY)
        private readonly auditRepository: IAuditRepository,
    ){}

    execute(query: AuditQuery): Promise<AuditPage> {
        return this.auditRepository.list(query);
    }
}
