import { Module } from '@nestjs/common';
import { AuditModule } from 'src/audit/audit.module';
import { AuthModule } from 'src/auth/auth.module';
import { DbModule } from 'src/db/db.module';
import { RolesModule } from 'src/roles/roles.module';
import { TenantsModule } from 'src/tenants/tenants.module';
import { UsersModule } from 'src/users/users.module';
import { GetPlatformMetricsUseCase } from './application/get-platform-metrics.use-case';
import { GetTenantSummaryUseCase } from './application/get-tenant-summary.use-case';
import { ListPlatformUsersUseCase } from './application/list-users.use-case';
import { ResetUserPasswordUseCase } from './application/reset-user-password.use-case';
import { StartSupportUseCase } from './application/start-support.use-case';
import { PlatformMetricsController } from './api/platform-metrics.controller';
import { TenantsAdminController } from './api/tenants-admin.controller';
import { UsersAdminController } from './api/users-admin.controller';
import { PLATFORM_REPOSITORY } from './domain/platform.repository';
import { PostgrePlatformRepository } from './infraestructure/postgre-platform.repository';

@Module({
  imports: [TenantsModule, UsersModule, RolesModule, AuthModule, AuditModule, DbModule],
  controllers: [TenantsAdminController, UsersAdminController, PlatformMetricsController],
  providers: [
    { provide: PLATFORM_REPOSITORY, useClass: PostgrePlatformRepository },
    GetTenantSummaryUseCase,
    StartSupportUseCase,
    ListPlatformUsersUseCase,
    ResetUserPasswordUseCase,
    GetPlatformMetricsUseCase,
  ],
})
export class PlatformModule {}
