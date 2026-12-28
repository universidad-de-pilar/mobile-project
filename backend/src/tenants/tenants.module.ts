import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from 'src/audit/audit.module';
import { PASSWORD_HASHER } from 'src/auth/application/ports/password-hasher';
import { BcryptPasswordHasher } from 'src/auth/infraestructure/bcrypt-password-hasher';
import { DbModule } from 'src/db/db.module';
import { UsersModule } from 'src/users/users.module';
import { TenantsController } from './api/tenants.controller';
import { CreateTenantUseCase } from './application/create.use-case';
import { GetAllTenantsUseCase } from './application/get-all.use-case';
import { SetTenantActiveUseCase } from './application/set-active.use-case';
import { SetTenantLicenseUseCase } from './application/set-license.use-case';
import { UpdateTenantUseCase } from './application/update.use-case';
import { TENANT_REPOSITORY } from './domain/tenant.repository';
import { PostgreTenantRepository } from './infraestructure/postgre-tenant.repository';
import { TenantOrmEntity } from './infraestructure/tenant.orm-entity';

@Module({
  imports: [TypeOrmModule.forFeature([TenantOrmEntity]), UsersModule, AuditModule, DbModule],
  controllers: [TenantsController],
  providers: [
    {
        provide: TENANT_REPOSITORY,
        useClass: PostgreTenantRepository
    },
    // Sin importar AuthModule: AuthModule ya importa TenantsModule.
    { provide: PASSWORD_HASHER, useClass: BcryptPasswordHasher },
    GetAllTenantsUseCase,
    CreateTenantUseCase,
    UpdateTenantUseCase,
    SetTenantActiveUseCase,
    SetTenantLicenseUseCase,
  ],
  exports:[TENANT_REPOSITORY]
})
export class TenantsModule {}
