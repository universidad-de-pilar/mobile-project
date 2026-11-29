import { Inject, Injectable } from "@nestjs/common";
import { withSelfOrderUrl } from "src/stores/domain/store-url";
import { AUDIT_REPOSITORY, type IAuditRepository } from "src/audit/domain/audit.repository";
import { PASSWORD_HASHER, type IPasswordHasher } from "src/auth/application/ports/password-hasher";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { USER_REPOSITORY, type IUserRepository } from "src/users/domain/user.repository";
import { emailTaken, invalidSlug, userNotFound } from "../domain/tenant.errors";
import { isValidSlug } from "../domain/tenant-slug";
import { TENANT_REPOSITORY, type ITenantRepository } from "../domain/tenant.repository";
import { webOrigin } from "../domain/web-origin";

export interface CreateTenantInput {
    name: string;
    slug: string;
    store: { name: string; slug: string; address?: string };
    owner_email: string;
    owner?: { first_name: string; last_name: string; password: string };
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
        @Inject(PASSWORD_HASHER)
        private readonly passwordHasher: IPasswordHasher,
    ){}

    async execute(input: CreateTenantInput, actorId: string){
        if (!isValidSlug(input.slug)) throw invalidSlug();

        const existing = await this.userRepository.getByEmail(input.owner_email);
        // Con `owner` se crea el usuario: el email no puede existir. Sin `owner` se vincula uno existente.
        if (input.owner && existing) throw emailTaken();
        if (!input.owner && !existing) throw userNotFound();

        // El hash va fuera de la transaccion: bcrypt es lento.
        const newOwner = input.owner && {
            email: input.owner_email,
            first_name: input.owner.first_name,
            last_name: input.owner.last_name,
            password_hash: await this.passwordHasher.hash(input.owner.password),
        };

        // Usuario, alta y auditoria en la misma transaccion: si algo falla no queda nada creado.
        const { tenant, store } = await this.unitOfWork.run(async (tx) => {
            const owner = newOwner ? await this.userRepository.createIfEmailFree(newOwner, tx) : existing;
            // null solo si otra alta tomo el email entre el chequeo y el insert.
            if (!owner) throw emailTaken();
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
                metadata: { name: created.tenant.name, slug: created.tenant.slug, owner_created: Boolean(newOwner) },
            }, tx);
            return created;
        });

        return { ...tenant, web_origin: webOrigin(tenant.slug), store: withSelfOrderUrl(tenant.slug, store) };
    }
}
