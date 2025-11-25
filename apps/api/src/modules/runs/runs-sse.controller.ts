import {
  Controller,
  ForbiddenException,
  Get,
  Logger,
  NotFoundException,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  TenantGuard,
  TenantContext,
  TenantParam,
  type TenantContextPayload,
} from '../tenant';

import { RunEventsEmitter, RunStatusEvent } from './run-events.emitter';
import { RunsRepository } from './repositories/runs.repository';

/**
 * SSE controller for real-time run status updates.
 *
 * Provides Server-Sent Events (SSE) endpoints for:
 * - Single run subscription: `GET /runs/:id/events`
 * - Tenant-wide subscription: `GET /runs/events`
 *
 * ## SSE Protocol
 *
 * Events are sent in standard SSE format:
 * ```
 * event: status
 * data: {"runId":"run_xxx","status":"running",...}
 *
 * :ping
 *
 * event: status
 * data: {"runId":"run_xxx","status":"succeeded",...}
 * ```
 *
 * ## Client Usage
 *
 * ```javascript
 * const es = new EventSource('/v1/runs/run_xxx/events?tenantId=xxx', {
 *   headers: { Authorization: 'Bearer ...' }
 * });
 *
 * es.addEventListener('status', (e) => {
 *   const event = JSON.parse(e.data);
 *   console.log(event.status);
 * });
 *
 * es.addEventListener('complete', () => {
 *   es.close();
 * });
 * ```
 *
 * ## Heartbeat
 *
 * A `:ping` comment is sent every 30 seconds to keep the connection alive
 * and detect dead connections early.
 */
@Controller('runs')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class RunsSseController {
  private readonly logger = new Logger(RunsSseController.name);

  /**
   * Heartbeat interval in milliseconds.
   */
  private static readonly HEARTBEAT_INTERVAL_MS = 30_000;

  /**
   * Terminal statuses that trigger stream completion.
   */
  private static readonly TERMINAL_STATUSES = new Set([
    'succeeded',
    'failed',
    'cancelled',
    'refunded',
  ]);

  constructor(
    private readonly eventsEmitter: RunEventsEmitter,
    private readonly runsRepo: RunsRepository,
  ) {}

  /**
   * Subscribe to events for a specific run.
   *
   * The stream will:
   * 1. Send initial state if run exists
   * 2. Stream status updates in real-time
   * 3. Send `complete` event and close when run reaches terminal state
   * 4. Send periodic heartbeats to keep connection alive
   */
  @Get(':id/events')
  @TenantParam('tenantId')
  async subscribeToRun(
    @Param('id') runId: string,
    @Query('tenantId') _tenantId: string, // Used by TenantGuard
    @TenantContext() ctx: TenantContextPayload,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    // Verify run exists and belongs to tenant
    const run = await this.runsRepo.findById(runId);

    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }

    if (run.tenantId !== ctx.tenantId) {
      throw new ForbiddenException(
        `Run ${runId} does not belong to tenant ${ctx.tenantId}`,
      );
    }

    this.logger.log(
      `SSE subscription started for run ${runId} by user ${ctx.userId}`,
    );

    // Set up SSE response
    this.setupSseResponse(res);

    // Send initial state
    const initialEvent: RunStatusEvent = {
      runId: run.runId,
      status: run.status,
      tenantId: run.tenantId,
      timestamp: run.updatedAt,
      outputs: run.outputs,
      error: run.error,
      receiptId: run.receiptId,
    };

    this.sendEvent(res, 'status', initialEvent);

    // If already terminal, complete immediately
    if (RunsSseController.TERMINAL_STATUSES.has(run.status)) {
      this.sendEvent(res, 'complete', { runId, finalStatus: run.status });
      res.end();
      return;
    }

    // Set up heartbeat
    const heartbeatInterval = setInterval(() => {
      if (!res.writableEnded) {
        this.sendHeartbeat(res);
      }
    }, RunsSseController.HEARTBEAT_INTERVAL_MS);

    // Subscribe to run events
    const unsubscribe = this.eventsEmitter.subscribe(runId, (event) => {
      if (res.writableEnded) return;

      this.sendEvent(res, 'status', event);

      // Close stream on terminal status
      if (RunsSseController.TERMINAL_STATUSES.has(event.status)) {
        this.sendEvent(res, 'complete', {
          runId,
          finalStatus: event.status,
        });
        this.cleanup(res, heartbeatInterval, unsubscribe);
      }
    });

    // Handle client disconnect
    req.on('close', () => {
      this.logger.debug(`Client disconnected from run ${runId} stream`);
      this.cleanup(res, heartbeatInterval, unsubscribe);
    });

    // Handle errors
    req.on('error', (err) => {
      this.logger.warn(`SSE error for run ${runId}: ${err.message}`);
      this.cleanup(res, heartbeatInterval, unsubscribe);
    });
  }

  /**
   * Subscribe to all events for the current tenant.
   *
   * Useful for dashboards showing all active runs.
   * Does not auto-close; client must close when done.
   */
  @Get('events')
  @TenantParam('tenantId')
  async subscribeToTenant(
    @Query('tenantId') _tenantId: string, // Used by TenantGuard
    @TenantContext() ctx: TenantContextPayload,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    this.logger.log(
      `SSE subscription started for tenant ${ctx.tenantId} by user ${ctx.userId}`,
    );

    // Set up SSE response
    this.setupSseResponse(res);

    // Send connected event
    this.sendEvent(res, 'connected', {
      tenantId: ctx.tenantId,
      timestamp: new Date().toISOString(),
    });

    // Set up heartbeat
    const heartbeatInterval = setInterval(() => {
      if (!res.writableEnded) {
        this.sendHeartbeat(res);
      }
    }, RunsSseController.HEARTBEAT_INTERVAL_MS);

    // Subscribe to tenant events
    const unsubscribe = this.eventsEmitter.subscribeToTenant(
      ctx.tenantId,
      (event) => {
        if (res.writableEnded) return;
        this.sendEvent(res, 'status', event);
      },
    );

    // Handle client disconnect
    req.on('close', () => {
      this.logger.debug(`Client disconnected from tenant ${ctx.tenantId} stream`);
      this.cleanup(res, heartbeatInterval, unsubscribe);
    });

    // Handle errors
    req.on('error', (err) => {
      this.logger.warn(`SSE error for tenant ${ctx.tenantId}: ${err.message}`);
      this.cleanup(res, heartbeatInterval, unsubscribe);
    });
  }

  /**
   * Set up response headers for SSE.
   */
  private setupSseResponse(res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering

    // Prevent response timeout
    res.setTimeout(0);

    // Flush headers immediately
    res.flushHeaders();
  }

  /**
   * Send an SSE event.
   */
  private sendEvent(res: Response, eventType: string, data: unknown): void {
    if (res.writableEnded) return;

    const payload = JSON.stringify(data);
    res.write(`event: ${eventType}\n`);
    res.write(`data: ${payload}\n\n`);
  }

  /**
   * Send a heartbeat comment.
   */
  private sendHeartbeat(res: Response): void {
    if (res.writableEnded) return;
    res.write(`:ping ${Date.now()}\n\n`);
  }

  /**
   * Clean up resources on disconnect.
   */
  private cleanup(
    res: Response,
    heartbeatInterval: NodeJS.Timeout,
    unsubscribe: () => void,
  ): void {
    clearInterval(heartbeatInterval);
    unsubscribe();

    if (!res.writableEnded) {
      res.end();
    }
  }
}

