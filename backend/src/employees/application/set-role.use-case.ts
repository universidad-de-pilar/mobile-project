import { Inject, Injectable } from "@nestjs/common";
import { AUDIT_REPOSITORY, type IAuditRepository } from "src/audit/domain/audit.repository";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { cannotChangeOwnRole, employeeNotFound, invalidStores, lastOwner } from "../domain/employee.errors";
import { EMPLOYEE_REPOSITORY, type IEmployeeRepository, type MemberRole } from "../domain/employee.repository";

export interface SetEmployeeRoleCommand {
    role: MemberRole;
    store_ids?: string[];
}

@Injectable()
export class SetEmployeeRoleUseCase {

    constructor(
        @Inject(EMPLOYEE_REPOSITORY)
        private readonly employeeRepository: IEmployeeRepository,
        @Inject(AUDIT_REPOSITORY)
        private readonly auditRepository: IAuditRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
    ){}

    async execute(tenantId: string, actorId: string, userId: string, command: SetEmployeeRoleCommand){
        if (actorId === userId) throw cannotChangeOwnRole();

        const member = await this.employeeRepository.findMember(tenantId, userId);
        if (!member) throw employeeNotFound();
        if (member.role === command.role) return member;

        // Al pasar a employee necesita locales validos del tenant.
        let storeIds: string[] | null = null;
        if (command.role === 'employee') {
            storeIds = [...new Set(command.store_ids ?? [])];
            if (storeIds.length === 0 || !(await this.employeeRepository.areActiveStoresOfTenant(tenantId, storeIds))) {
                throw invalidStores();
            }
        }

        // Lock por tenant: dos bajas de owner concurrentes no pueden dejarlo sin owners activos.
        await this.unitOfWork.run(async (tx) => {
            await this.employeeRepository.lockTenantOwners(tenantId, tx);
            const current = await this.employeeRepository.findMember(tenantId, userId, tx);
            if (!current) throw employeeNotFound();
            if (current.role === command.role) return;
            // Bajar a un owner inactivo no cambia la cantidad de owners activos.
            if (current.role === 'owner' && current.is_active
                && (await this.employeeRepository.countActiveOwners(tenantId, userId, tx)) === 0) {
                throw lastOwner();
            }

            await this.employeeRepository.setRole(tenantId, userId, command.role, storeIds, tx);
            await this.auditRepository.record({
                actor_user_id: actorId,
                tenant_id: tenantId,
                action: 'member.role_change',
                target: `user:${userId}`,
                metadata: { from: current.role, to: command.role },
            }, tx);
        });

        return (await this.employeeRepository.findMember(tenantId, userId))!;
    }
}
