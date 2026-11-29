import { Controller, Get, Query } from '@nestjs/common';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { ListAuditUseCase } from '../application/list-audit.use-case';
import { AuditQueryDto } from './dto/audit-query.dto';

@Controller('audit')
export class AuditController {
  constructor(private readonly listAudit: ListAuditUseCase) {}

  @Get()
  @RequirePermissions('platform:read')
  list(@Query() query: AuditQueryDto) {
    return this.listAudit.execute(query);
  }
}
