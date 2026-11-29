import { Inject, Injectable, NestInterceptor, ExecutionContext, CallHandler } from "@nestjs/common";
import { Observable, mergeMap } from "rxjs";
import { logger } from "src/logging/app-logger";
import { ROLE_REPOSITORY, type IRoleRepository } from "src/roles/domain/role.repository";
import { AUDIT_REPOSITORY, type IAuditRepository } from "../domain/audit.repository";

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Audita toda escritura del root dentro de un tenant. El panel de plataforma audita en sus use cases.
@Injectable()
export class AuditInterceptor implements NestInterceptor {

    constructor(
        @Inject(AUDIT_REPOSITORY)
        private readonly auditRepository: IAuditRepository,
        @Inject(ROLE_REPOSITORY)
        private readonly roleRepository: IRoleRepository,
    ){}

    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
        const request = context.switchToHttp().getRequest();
        return next.handle().pipe(
            // mergeMap: si la auditoria falla, la respuesta no se emite (el panel recibe 500).
            mergeMap(async (data) => {
                await this.audit(request);
                return data;
            }),
        );
    }

    private async audit(request: any): Promise<void> {
        const userId = request.user?.sub;
        const tenant = request.tenant;
        // Contextos disjuntos: sin tenant es panel de plataforma, que audita en sus use cases.
        if (!tenant || !userId || !MUTATING.has(request.method)) return;
        if (!(await this.roleRepository.isRoot(userId))) return;

        const path = String(request.originalUrl ?? request.url ?? request.path ?? '').split('?')[0];
        try {
            await this.auditRepository.record({
                actor_user_id: userId,
                tenant_id: tenant.tenant_id,
                action: `${request.method} ${path}`.slice(0, 100),
                target: path.slice(0, 255),
                metadata: {},
            });
        } catch (error) {
            // La respuesta todavia no salio: se corta con 500 y se deja rastro del fallo.
            logger.error(error as Error, 'AuditInterceptor');
            throw error;
        }
    }
}
