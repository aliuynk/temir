import type { RunStatus } from '../domain/run-status';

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
 * Abstract interface for run event distribution.
 *
 * Implementations:
 * - InMemoryRunEventBus: Local EventEmitter for single-instance deployments
 * - RedisRunEventBus: Redis pub/sub for horizontal scaling
 *
 * The interface ensures consistent behavior regardless of the underlying
 * transport mechanism.
 */
export interface IRunEventBus {
  /**
   * Publish a run status event.
   *
   * The event will be delivered to:
   * 1. Subscribers listening to the specific run
   * 2. Subscribers listening to all runs for the tenant
   */
  publish(event: RunStatusEvent): Promise<void>;

  /**
   * Subscribe to events for a specific run.
   *
   * @returns Cleanup function to unsubscribe
   */
  subscribeToRun(runId: string, listener: RunEventListener): () => void;

  /**
   * Subscribe to all events for a tenant.
   *
   * @returns Cleanup function to unsubscribe
   */
  subscribeToTenant(tenantId: string, listener: RunEventListener): () => void;

  /**
   * Get the number of subscribers for a specific run.
   */
  getRunSubscriberCount(runId: string): number;

  /**
   * Get the number of subscribers for a tenant.
   */
  getTenantSubscriberCount(tenantId: string): number;

  /**
   * Graceful shutdown hook.
   */
  shutdown(): Promise<void>;
}

/**
 * Token for dependency injection.
 */
export const RUN_EVENT_BUS = Symbol('RUN_EVENT_BUS');









