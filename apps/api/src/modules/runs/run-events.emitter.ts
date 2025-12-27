import type { OnModuleDestroy } from '@nestjs/common';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { InMemoryRunEventBus } from './event-bus/in-memory-event-bus';
import type {
  IRunEventBus,
  RunEventListener,
  RunStatusEvent,
} from './event-bus/run-event-bus.interface';
import { RUN_EVENT_BUS } from './event-bus/run-event-bus.interface';

// Re-export types for backward compatibility
export type { RunEventListener, RunStatusEvent };

/**
 * Service for emitting and subscribing to run status events.
 *
 * This service is a facade over the configurable IRunEventBus implementation.
 * By default, it uses an in-memory event bus. When REDIS_URL is configured,
 * it automatically switches to Redis pub/sub for horizontal scaling.
 *
 * ## Configuration
 *
 * - In-memory (default): No configuration needed. Works for single-instance.
 * - Redis: Set `REDIS_URL=redis://host:6379` for multi-instance deployments.
 *
 * ## Event Channels
 *
 * Events are published on two channels:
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
  private readonly eventBus: IRunEventBus;
  private readonly ownsEventBus: boolean;

  constructor(
    @Optional()
    @Inject(RUN_EVENT_BUS)
    eventBus?: IRunEventBus,
  ) {
    // If no event bus is injected, create a fallback in-memory one
    // This maintains backward compatibility for tests and modules that
    // don't import EventBusModule
    if (eventBus) {
      this.eventBus = eventBus;
      this.ownsEventBus = false;
      this.logger.log('Using injected event bus');
    } else {
      this.eventBus = new InMemoryRunEventBus();
      this.ownsEventBus = true;
      this.logger.log('Created fallback in-memory event bus');
    }
  }

  async onModuleDestroy(): Promise<void> {
    // Only shut down if we own the event bus
    if (this.ownsEventBus) {
      await this.eventBus.shutdown();
    }
  }

  /**
   * Emit a run status event.
   *
   * Called by RunsService when status transitions occur.
   */
  emit(event: RunStatusEvent): void {
    // Fire and forget - don't block on publish
    this.eventBus.publish(event).catch((error) => {
      this.logger.error({ err: error, runId: event.runId }, 'Failed to publish run event');
    });
  }

  /**
   * Subscribe to events for a specific run.
   *
   * @returns Unsubscribe function
   */
  subscribe(runId: string, listener: RunEventListener): () => void {
    return this.eventBus.subscribeToRun(runId, listener);
  }

  /**
   * Subscribe to all events for a tenant.
   *
   * Useful for dashboard views that show all active runs.
   *
   * @returns Unsubscribe function
   */
  subscribeToTenant(tenantId: string, listener: RunEventListener): () => void {
    return this.eventBus.subscribeToTenant(tenantId, listener);
  }

  /**
   * Get subscriber count for a run.
   */
  getSubscriberCount(runId: string): number {
    return this.eventBus.getRunSubscriberCount(runId);
  }

  /**
   * Get subscriber count for a tenant.
   */
  getTenantSubscriberCount(tenantId: string): number {
    return this.eventBus.getTenantSubscriberCount(tenantId);
  }
}
