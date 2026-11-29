import { Inject, Injectable } from "@nestjs/common";
import { PASSWORD_HASHER, type IPasswordHasher } from "src/auth/application/ports/password-hasher";
import { AUDIT_REPOSITORY, type IAuditRepository } from "src/audit/domain/audit.repository";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { ROLE_REPOSITORY, type IRoleRepository } from "src/roles/domain/role.repository";
import { USER_REPOSITORY, type IUserRepository } from "src/users/domain/user.repository";
import { platformUserNotFound, userIsRoot } from "../domain/platform.errors";

@Injectable()
export class ResetUserPasswordUseCase {

    constructor(
        @Inject(USER_REPOSITORY)
        private readonly userRepository: IUserRepository,
        @Inject(ROLE_REPOSITORY)
        private readonly roleRepository: IRoleRepository,
        @Inject(PASSWORD_HASHER)
        private readonly passwordHasher: IPasswordHasher,
        @Inject(AUDIT_REPOSITORY)
        private readonly auditRepository: IAuditRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
    ){}

    // El root fija una contrasena temporal; nunca se guarda ni se devuelve.
    async execute(userId: string, password: string, actorId: string): Promise<{ user_id: string; email: string }> {
        const user = await this.userRepository.getById(userId);
        if (!user) throw platformUserNotFound();
        if (await this.roleRepository.isRoot(userId)) throw userIsRoot();

        // bcrypt queda fuera de la transaccion: es lento y no necesita rollback.
        const passwordHash = await this.passwordHasher.hash(password);

        await this.unitOfWork.run(async (tx) => {
            const updated = await this.userRepository.updatePasswordHash(userId, passwordHash, tx);
            if (!updated) throw platformUserNotFound();
            await this.auditRepository.record({
                actor_user_id: actorId,
                tenant_id: null,
                action: 'user.reset_password',
                target: `user:${user.email}`,
                metadata: { user_id: user.user_id },
            }, tx);
        });

        return { user_id: user.user_id, email: user.email };
    }
}
