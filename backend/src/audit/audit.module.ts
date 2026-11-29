import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { RolesModule } from 'src/roles/roles.module';
import { AuditInterceptor } from './api/audit.interceptor';
import { AuditController } from './api/audit.controller';
import { ListAuditUseCase } from './application/list-audit.use-case';
import { AUDIT_REPOSITORY } from './domain/audit.repository';
import { PostgreAuditRepository } from './infraestructure/postgre-audit.repository';

@Module({
  imports: [RolesModule],
  controllers: [AuditController],
  providers: [
    { provide: AUDIT_REPOSITORY, useClass: PostgreAuditRepository },
    ListAuditUseCase,
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [AUDIT_REPOSITORY],
})
export class AuditModule {}
