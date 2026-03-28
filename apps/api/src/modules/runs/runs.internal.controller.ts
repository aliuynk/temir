import { Body, Controller, Logger, Param, Post, UseGuards } from '@nestjs/common';

import { InternalTokenGuard } from '../../common/guards/internal-token.guard';
import { CostTrackerService, type CostEventInput } from './cost-tracker.service';
import { UpdateRunStatusDto } from './dto/update-run-status.dto';
import { RunsService } from './runs.service';

@Controller('internal/runs')
@UseGuards(InternalTokenGuard)
export class RunsInternalController {
  private readonly logger = new Logger(RunsInternalController.name);

  constructor(
    private readonly runs: RunsService,
    private readonly costTracker: CostTrackerService,
  ) {}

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

  /**
   * Receive cost events from the Temporal worker during model adapter invocations.
   *
   * These events feed the Live Receipt Stream — real-time cost tracking
   * that is streamed to users via SSE/WebSocket.
   */
  @Post(':id/cost-events')
  async receiveCostEvent(
    @Param('id') runId: string,
    @Body() body: Record<string, unknown>,
  ) {
    const event: CostEventInput = {
      runId,
      tenantId: (body.tenantId as string) ?? '',
      type: (body.type as string) ?? 'tick',
      timestamp: (body.timestamp as string) ?? new Date().toISOString(),
      sourceModel: body.source_model as string | undefined,
      sourceHelper: body.source_helper as string | undefined,
      sourceBuilder: body.source_builder as string | undefined,
      cumulativeMinor: body.cumulative_minor as number | undefined,
      deltaMinor: body.delta_minor as number | undefined,
      costMinor: body.cost_minor as number | undefined,
      resource: body.resource as string | undefined,
      quantity: body.quantity as number | undefined,
      event: body.event as string | undefined,
      adapterType: body.adapter_type as string | undefined,
      durationMs: body.duration_ms as number | undefined,
      warningType: body.warning_type as string | undefined,
      message: body.message as string | undefined,
      metadata: body.metadata as Record<string, unknown> | undefined,
    };

    await this.costTracker.processCostEvent(event);

    return { ok: true };
  }
}
