import { Controller, Get, Query } from '@nestjs/common';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { GetPlatformMetricsUseCase } from '../application/get-platform-metrics.use-case';
import { PlatformMetricsQueryDto } from './dto/platform-metrics-query.dto';

@Controller('metrics')
export class PlatformMetricsController {
  constructor(private readonly getPlatformMetrics: GetPlatformMetricsUseCase) {}

  @Get('platform')
  @RequirePermissions('platform:read')
  platform(@Query() query: PlatformMetricsQueryDto) {
    return this.getPlatformMetrics.execute(query);
  }
}
