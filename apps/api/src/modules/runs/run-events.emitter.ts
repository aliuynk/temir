import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter } from 'events';

import type { RunStatus } from './domain/run-status';

/**
 * Event payload emitted when a run's status changes.
 */
export interface RunStatusEvent {
  /** Run identifier */
  runId: string;
  /** New status */
  status: RunStatus;
  /** Tenant that owns the run */
  tenantId: string;
  /** Timestamp of the event */
  timestamp: Date;
  /** Additional event details */
  detail?: Record<string, unknown> | null;
  /** Outputs (only on success) */
  outputs?: Record<string, unknown>;
  /** Error info (only on failure) */
  error?: Record<string, unknown> | null;
  /** Receipt ID (only on success) */
  receiptId?: string | null;
}

/**
 * Listener function for run events.
 */
export type RunEventListener = (event: RunStatusEvent) => void;

/**
 * Service for emitting and subscribing to run status events.
 *
 * This is the core abstraction for real-time run updates. Currently uses
 * Node.js EventEmitter for in-process communication.
 *
 * ## Scalability Path
 *
 * For horizontal scaling across multiple API instances, this service can be
 * extended to use Redis pub/sub:
 *
 * 1. **emit()** publishes to Redis channel `run:${runId}`
 * 2. **subscribe()** subscribes to Redis channel
 * 3. Local EventEmitter bridges Redis → local subscribers
 *
 * The public interface remains unchanged, making this a drop-in upgrade.
 *
 * ## Event Channels
 *
 * Events are emitted on two channels:
 * - `run:${runId}` - Per-run channel for specific run subscriptions
 * - `tenant:${tenantId}` - Tenant-wide channel for dashboard views
 *
 * @example
 * ```typescript
 * // Subscribe to a specific run
 * const unsubscribe = emitter.subscribe(runId, (event) => {
 *   console.log(`Run ${event.runId} is now ${event.status}`);
 * });
 *
 * // Clean up when done
 * unsubscribe();
 * ```
 */
@Injectable()
export class RunEventsEmitter implements OnModuleDestroy {
  private readonly logger = new Logger(RunEventsEmitter.name);
  private readonly emitter = new EventEmitter();

  /**
   * Maximum listeners per event to avoid memory leak warnings.
   * Each SSE connection is one listener.
   */
  private static readonly MAX_LISTENERS_PER_RUN = 100;

  constructor() {
    // Increase max listeners since each SSE connection adds one
    this.emitter.setMaxListeners(1000);
  }

  onModuleDestroy() {
    this.emitter.removeAllListeners();
  }

  /**
   * Emit a run status event.
   *
   * Called by RunsService when status transitions occur.
   */
  emit(event: RunStatusEvent): void {
    const runChannel = this.runChannel(event.runId);
    const tenantChannel = this.tenantChannel(event.tenantId);

    // Emit to run-specific channel
    this.emitter.emit(runChannel, event);

    // Emit to tenant-wide channel
    this.emitter.emit(tenantChannel, event);

    this.logger.debug(
      `Emitted event for run ${event.runId}: ${event.status} (listeners: run=${this.emitter.listenerCount(runChannel)}, tenant=${this.emitter.listenerCount(tenantChannel)})`,
    );
  }

  /**
   * Subscribe to events for a specific run.
   *
   * @returns Unsubscribe function
   */
  subscribe(runId: string, listener: RunEventListener): () => void {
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

  /**
   * Subscribe to all events for a tenant.
   *
   * Useful for dashboard views that show all active runs.
   *
   * @returns Unsubscribe function
   */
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

  /**
   * Get subscriber count for a run.
   */
  getSubscriberCount(runId: string): number {
    return this.emitter.listenerCount(this.runChannel(runId));
  }

  /**
   * Get subscriber count for a tenant.
   */
  getTenantSubscriberCount(tenantId: string): number {
    return this.emitter.listenerCount(this.tenantChannel(tenantId));
  }

  private runChannel(runId: string): string {
    return `run:${runId}`;
  }

  private tenantChannel(tenantId: string): string {
    return `tenant:${tenantId}`;
  }
}

