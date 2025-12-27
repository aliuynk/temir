import { EventEmitter } from 'events';

import type { OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';

import type { IRunEventBus, RunEventListener, RunStatusEvent } from './run-event-bus.interface';

/**
 * In-memory implementation of the run event bus.
 *
 * Uses Node.js EventEmitter for local pub/sub. Suitable for:
 * - Local development
 * - Single-instance deployments
 * - Testing
 *
 * For horizontal scaling across multiple API instances, use RedisRunEventBus.
 *
 * ## Event Channels
 *
 * Events are emitted on two channels:
 * - `run:${runId}` - Per-run channel for specific run subscriptions
 * - `tenant:${tenantId}` - Tenant-wide channel for dashboard views
 */
@Injectable()
export class InMemoryRunEventBus implements IRunEventBus, OnModuleDestroy {
  private readonly logger = new Logger(InMemoryRunEventBus.name);
  private readonly emitter = new EventEmitter();

  constructor() {
    // Increase max listeners since each SSE connection adds one
    this.emitter.setMaxListeners(1000);
    this.logger.log('Initialized InMemoryRunEventBus (single-instance mode)');
  }

  onModuleDestroy() {
    return this.shutdown();
  }

  async publish(event: RunStatusEvent): Promise<void> {
    const runChannel = this.runChannel(event.runId);
    const tenantChannel = this.tenantChannel(event.tenantId);

    // Emit to run-specific channel
    this.emitter.emit(runChannel, event);

    // Emit to tenant-wide channel
    this.emitter.emit(tenantChannel, event);

    this.logger.debug(
      `Published event for run ${event.runId}: ${event.status} ` +
        `(listeners: run=${this.emitter.listenerCount(runChannel)}, ` +
        `tenant=${this.emitter.listenerCount(tenantChannel)})`,
    );
  }

  subscribeToRun(runId: string, listener: RunEventListener): () => void {
    const channel = this.runChannel(runId);
    this.emitter.on(channel, listener);

    this.logger.debug(
      `New subscriber for run ${runId} (total: ${this.emitter.listenerCount(channel)})`,
    );

    return () => {
      this.emitter.off(channel, listener);
      this.logger.debug(
        `Subscriber removed for run ${runId} (remaining: ${this.emitter.listenerCount(channel)})`,
      );
    };
  }

  subscribeToTenant(tenantId: string, listener: RunEventListener): () => void {
    const channel = this.tenantChannel(tenantId);
    this.emitter.on(channel, listener);

    this.logger.debug(
      `New tenant subscriber for ${tenantId} (total: ${this.emitter.listenerCount(channel)})`,
    );

    return () => {
      this.emitter.off(channel, listener);
      this.logger.debug(
        `Tenant subscriber removed for ${tenantId} (remaining: ${this.emitter.listenerCount(channel)})`,
      );
    };
  }

  getRunSubscriberCount(runId: string): number {
    return this.emitter.listenerCount(this.runChannel(runId));
  }

  getTenantSubscriberCount(tenantId: string): number {
    return this.emitter.listenerCount(this.tenantChannel(tenantId));
  }

  async shutdown(): Promise<void> {
    this.emitter.removeAllListeners();
    this.logger.log('InMemoryRunEventBus shut down');
  }

  private runChannel(runId: string): string {
    return `run:${runId}`;
  }

  private tenantChannel(tenantId: string): string {
    return `tenant:${tenantId}`;
  }
}
