import { Inject, Injectable } from "@nestjs/common";
import { employeeNotEditable, employeeNotFound } from "../domain/employee.errors";
import { EMPLOYEE_REPOSITORY, type IEmployeeRepository } from "../domain/employee.repository";

@Injectable()
export class SetEmployeeMetricsUseCase {

    constructor(
        @Inject(EMPLOYEE_REPOSITORY)
        private readonly employeeRepository: IEmployeeRepository,
    ){}

    async execute(tenantId: string, userId: string, enabled: boolean){
        const member = await this.employeeRepository.findMember(tenantId, userId);
        if (!member) throw employeeNotFound();
        if (member.role !== 'employee') throw employeeNotEditable();

        return this.employeeRepository.setMetrics(tenantId, userId, enabled);
    }
}
