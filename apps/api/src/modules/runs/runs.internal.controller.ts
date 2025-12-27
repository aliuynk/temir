import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';

import { UpdateRunStatusDto } from './dto/update-run-status.dto';
import { RunsService } from './runs.service';
import { InternalTokenGuard } from '../../common/guards/internal-token.guard';

@Controller('internal/runs')
@UseGuards(InternalTokenGuard)
export class RunsInternalController {
  constructor(private readonly runs: RunsService) {}

  @Post(':id/transition')
  async transition(@Param('id') id: string, @Body() body: UpdateRunStatusDto) {
    return this.runs.transitionStatus({
      runId: id,
      status: body.status,
      outputs: body.outputs,
      receiptId: body.receiptId,
      hostId: body.hostId,
      platformCostMinor: body.platformCostMinor,
      error: body.error
        ? {
            reason: body.error.reason,
            message: body.error.message,
            retryable: body.error.retryable ?? undefined,
            details: body.error.details ?? undefined,
          }
        : null,
    });
  }
}
