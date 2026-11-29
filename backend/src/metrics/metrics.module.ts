import { Module } from '@nestjs/common';
import { TenantsModule } from 'src/tenants/tenants.module';
import { MetricsController } from './api/metrics.controller';
import { GetSalesMetricsUseCase } from './application/get-sales-metrics.use-case';
import { METRICS_REPOSITORY } from './domain/metrics.repository';
import { PostgreMetricsRepository } from './infraestructure/postgre-metrics.repository';

@Module({
  imports: [TenantsModule],
  controllers: [MetricsController],
  providers: [
    { provide: METRICS_REPOSITORY, useClass: PostgreMetricsRepository },
    GetSalesMetricsUseCase,
  ],
})
export class MetricsModule {}
