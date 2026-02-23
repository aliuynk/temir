import { Module } from '@nestjs/common';

import { MetricsController } from './metrics.controller';
import { ApiMetricsService } from './metrics.service';

@Module({
  controllers: [MetricsController],
  providers: [ApiMetricsService],
  exports: [ApiMetricsService],
})
export class MetricsModule {}
