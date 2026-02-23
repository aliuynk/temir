import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';

import { ApiMetricsService } from './metrics.service';

@Controller()
export class MetricsController {
  constructor(private readonly metrics: ApiMetricsService) {}

  @Get('metrics')
  async getMetrics(@Res() res: Response): Promise<void> {
    res.setHeader('Content-Type', this.metrics.contentType);
    res.send(await this.metrics.getMetrics());
  }
}
