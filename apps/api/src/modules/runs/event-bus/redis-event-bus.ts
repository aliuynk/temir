import { EventEmitter } from 'events';

import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';

import type { IRunEventBus, RunEventListener, RunStatusEvent } from './run-event-bus.interface';

export function formatRedisEndpointForLogs(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    return `${parsed.protocol}//${parsed.host}${path}`;
  } catch {
    return '<redacted>';
  }
}

/**
 * Redis configuration for the event bus.
 */
export interface RedisEventBusConfig {
  /** Redis connection URL (e.g., redis://localhost:6379) */
  url: string;
  /** Key prefix for pub/sub channels */
  keyPrefix?: string;
  /** When true, fail startup if Redis cannot be used */
  required?: boolean;
  /** Connection retry attempts */
  maxRetries?: number;
  /** Retry delay in milliseconds */
  retryDelayMs?: number;
}

/**
 * Redis pub/sub implementation of the run event bus.
 *
 * Uses Redis pub/sub for distributing events across multiple API instances.
 * Suitable for horizontal scaling in production deployments.
 *
 * ## Architecture
 *
 * ```
 * API Instance 1                API Instance 2
 *       │                              │
 *       ├─► Redis Publisher ──────────►│
 *       │         │                    │
 *       │         ▼                    │
 *       │    Redis Pub/Sub ────────────┤
 *       │         │                    │
 *       │         ▼                    ▼
 *       ├── Local Emitter ────── Local Emitter
 *       │         │                    │
 *       ▼         ▼                    ▼
 *   SSE Clients  SSE Clients      SSE Clients
 * ```
 *
 * ## Channel Structure
 *
 * - `ac:run:{runId}` - Per-run events
 * - `ac:tenant:{tenantId}` - Tenant-wide events
 *
 * ## Fallback Behavior
 *
 * If Redis connection fails, the bus falls back to local-only delivery
 * and logs warnings. This ensures SSE continues working (within the
 * same instance) even during Redis outages.
 */
@Injectable()
export class RedisRunEventBus implements IRunEventBus, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisRunEventBus.name);
  private readonly localEmitter = new EventEmitter();
  private readonly config: RedisEventBusConfig;

  // Redis clients - using dynamic import to avoid hard dependency
  private publisher: any = null;
  private subscriber: any = null;
  private isConnected = false;
  private subscribedChannels = new Set<string>();

  constructor(config?: RedisEventBusConfig) {
    this.config = {
      url: config?.url ?? process.env.REDIS_URL ?? 'redis://localhost:6379',
      keyPrefix: config?.keyPrefix ?? 'ac',
      required: config?.required ?? false,
      maxRetries: config?.maxRetries ?? 5,
      retryDelayMs: config?.retryDelayMs ?? 1000,
    };

    this.localEmitter.setMaxListeners(1000);
  }

  async onModuleInit(): Promise<void> {
    try {
      // Dynamic import of ioredis
      const Redis = await this.loadRedisClient();
      if (!Redis) {
        const message =
          'ioredis not available - falling back to in-memory event bus. ' +
          'Install ioredis for horizontal scaling: pnpm add ioredis';
        if (this.config.required) {
          throw new Error(message);
        }
        this.logger.warn(message);
        return;
      }

      const redisOptions = {
        maxRetriesPerRequest: this.config.maxRetries,
        retryDelayOnFailover: this.config.retryDelayMs,
        lazyConnect: true,
      };

      this.publisher = new Redis(this.config.url, redisOptions);
      this.subscriber = new Redis(this.config.url, redisOptions);

      // Set up subscriber message handler
      this.subscriber.on('message', (channel: string, message: string) => {
        this.handleIncomingMessage(channel, message);
      });

      // Connect with retry
      await Promise.all([this.publisher.connect(), this.subscriber.connect()]);

      this.isConnected = true;
      this.logger.log(
        `Connected to Redis at ${formatRedisEndpointForLogs(this.config.url)} for event bus`,
      );
    } catch (error) {
      const message = this.config.required
        ? 'Failed to initialize Redis event bus'
        : 'Failed to connect to Redis - falling back to local-only delivery';
      this.logger.error({ err: error }, message);
      this.isConnected = false;
      if (this.config.required) {
        throw error;
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    return this.shutdown();
  }

  async publish(event: RunStatusEvent): Promise<void> {
    const runChannel = this.runChannel(event.runId);
    const tenantChannel = this.tenantChannel(event.tenantId);
    const message = JSON.stringify(this.serializeEvent(event));

    if (this.isConnected && this.publisher) {
      try {
        // Publish to Redis for cross-instance delivery
        await Promise.all([
          this.publisher.publish(runChannel, message),
          this.publisher.publish(tenantChannel, message),
        ]);

        this.logger.debug(`Published to Redis: ${event.runId} (status: ${event.status})`);
      } catch (error) {
        this.logger.warn(
          { err: error },
          `Redis publish failed for run ${event.runId} - delivering locally only`,
        );
        // Fall through to local delivery
      }
    }

    // Always emit locally for this instance's subscribers
    this.localEmitter.emit(runChannel, event);
    this.localEmitter.emit(tenantChannel, event);
  }

  subscribeToRun(runId: string, listener: RunEventListener): () => void {
    const channel = this.runChannel(runId);

    // Subscribe to Redis channel (if connected and not already subscribed)
    this.ensureRedisSubscription(channel);

    // Add local listener
    this.localEmitter.on(channel, listener);

    this.logger.debug(
      `Subscribed to run ${runId} (local listeners: ${this.localEmitter.listenerCount(channel)})`,
    );

    return () => {
      this.localEmitter.off(channel, listener);
      this.maybeUnsubscribeRedis(channel);
      this.logger.debug(
        `Unsubscribed from run ${runId} (remaining: ${this.localEmitter.listenerCount(channel)})`,
      );
    };
  }

  subscribeToTenant(tenantId: string, listener: RunEventListener): () => void {
    const channel = this.tenantChannel(tenantId);

    // Subscribe to Redis channel (if connected and not already subscribed)
    this.ensureRedisSubscription(channel);

    // Add local listener
    this.localEmitter.on(channel, listener);

    this.logger.debug(
      `Subscribed to tenant ${tenantId} (local listeners: ${this.localEmitter.listenerCount(channel)})`,
    );

    return () => {
      this.localEmitter.off(channel, listener);
      this.maybeUnsubscribeRedis(channel);
      this.logger.debug(
        `Unsubscribed from tenant ${tenantId} (remaining: ${this.localEmitter.listenerCount(channel)})`,
      );
    };
  }

  getRunSubscriberCount(runId: string): number {
    return this.localEmitter.listenerCount(this.runChannel(runId));
  }

  getTenantSubscriberCount(tenantId: string): number {
    return this.localEmitter.listenerCount(this.tenantChannel(tenantId));
  }

  async shutdown(): Promise<void> {
    this.localEmitter.removeAllListeners();
    this.subscribedChannels.clear();

    if (this.publisher) {
      try {
        await this.publisher.quit();
      } catch (e) {
        this.logger.warn({ err: e }, 'Error closing Redis publisher');
      }
    }

    if (this.subscriber) {
      try {
        await this.subscriber.quit();
      } catch (e) {
        this.logger.warn({ err: e }, 'Error closing Redis subscriber');
      }
    }

    this.isConnected = false;
    this.logger.log('RedisRunEventBus shut down');
  }

  private runChannel(runId: string): string {
    return `${this.config.keyPrefix}:run:${runId}`;
  }

  private tenantChannel(tenantId: string): string {
    return `${this.config.keyPrefix}:tenant:${tenantId}`;
  }

  private serializeEvent(event: RunStatusEvent): Record<string, unknown> {
    return {
      ...event,
      timestamp: event.timestamp.toISOString(),
    };
  }

  private deserializeEvent(data: Record<string, unknown>): RunStatusEvent {
    return {
      ...data,
      timestamp: new Date(data.timestamp as string),
    } as RunStatusEvent;
  }

  private handleIncomingMessage(channel: string, message: string): void {
    try {
      const data = JSON.parse(message) as Record<string, unknown>;
      const event = this.deserializeEvent(data);

      // Emit to local subscribers
      this.localEmitter.emit(channel, event);

      this.logger.debug(
        `Received Redis message on ${channel}: ${event.runId} (status: ${event.status})`,
      );
    } catch (error) {
      this.logger.error({ err: error, channel, message }, 'Failed to parse incoming Redis message');
    }
  }

  private ensureRedisSubscription(channel: string): void {
    if (!this.isConnected || !this.subscriber || this.subscribedChannels.has(channel)) {
      return;
    }

    this.subscriber.subscribe(channel).catch((error: Error) => {
      this.logger.warn({ err: error, channel }, 'Failed to subscribe to Redis channel');
    });

    this.subscribedChannels.add(channel);
  }

  private maybeUnsubscribeRedis(channel: string): void {
    if (
      !this.isConnected ||
      !this.subscriber ||
      !this.subscribedChannels.has(channel) ||
      this.localEmitter.listenerCount(channel) > 0
    ) {
      return;
    }

    this.subscriber.unsubscribe(channel).catch((error: Error) => {
      this.logger.warn({ err: error, channel }, 'Failed to unsubscribe from Redis channel');
    });

    this.subscribedChannels.delete(channel);
  }

  private async loadRedisClient(): Promise<any> {
    try {
      // Use require so this remains optional in environments without Redis.

      const module = require('ioredis');
      return module.default || module;
    } catch {
      return null;
    }
  }
}
