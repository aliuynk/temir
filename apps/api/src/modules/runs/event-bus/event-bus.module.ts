import type { Provider } from '@nestjs/common';
import { Logger, Module } from '@nestjs/common';

import { InMemoryRunEventBus } from './in-memory-event-bus';
import type { RedisEventBusConfig } from './redis-event-bus';
import { RedisRunEventBus } from './redis-event-bus';
import { RUN_EVENT_BUS } from './run-event-bus.interface';

/**
 * Event bus mode configuration.
 *
 * - 'memory': In-memory EventEmitter (single instance only)
 * - 'redis': Redis pub/sub (horizontal scaling)
 * - 'auto': Automatically select based on REDIS_URL availability
 */
type EventBusMode = 'memory' | 'redis' | 'auto';

/**
 * Module that provides the run event bus based on configuration.
 *
 * ## Configuration
 *
 * Set `EVENT_BUS_MODE` environment variable:
 * - `memory` - Force in-memory (for local dev/testing)
 * - `redis` - Force Redis (requires REDIS_URL)
 * - `auto` - Use Redis if REDIS_URL is set, otherwise memory (default)
 *
 * ## Usage
 *
 * ```typescript
 * @Module({
 *   imports: [EventBusModule],
 * })
 * export class RunsModule {}
 *
 * @Injectable()
 * export class MyService {
 *   constructor(
 *     @Inject(RUN_EVENT_BUS)
 *     private readonly eventBus: IRunEventBus,
 *   ) {}
 * }
 * ```
 */
@Module({})
export class EventBusModule {
  private static readonly logger = new Logger(EventBusModule.name);

  static forRoot(): typeof EventBusModule {
    return this;
  }

  static get providers(): Provider[] {
    return [this.createEventBusProvider()];
  }

  static get exports(): (string | symbol)[] {
    return [RUN_EVENT_BUS];
  }

  private static createEventBusProvider(): Provider {
    const mode = this.getEventBusMode();
    const redisUrl = process.env.REDIS_URL;

    if (mode === 'redis' && !redisUrl) {
      throw new Error('EVENT_BUS_MODE=redis requires REDIS_URL to be configured');
    }

    if (mode === 'redis' || (mode === 'auto' && redisUrl)) {
      this.logger.log(
        `Configuring Redis event bus (mode=${mode}, url=${redisUrl ? 'set' : 'not set'})`,
      );

      const config: RedisEventBusConfig = {
        url: redisUrl ?? 'redis://localhost:6379',
        keyPrefix: process.env.EVENT_BUS_KEY_PREFIX ?? 'ac',
        required: mode === 'redis',
      };

      return {
        provide: RUN_EVENT_BUS,
        useFactory: () => new RedisRunEventBus(config),
      };
    }

    this.logger.log(
      `Configuring in-memory event bus (mode=${mode})` +
        (mode === 'auto' ? ' - set REDIS_URL for horizontal scaling' : ''),
    );

    return {
      provide: RUN_EVENT_BUS,
      useClass: InMemoryRunEventBus,
    };
  }

  private static getEventBusMode(): EventBusMode {
    const mode = process.env.EVENT_BUS_MODE?.toLowerCase();
    if (mode === 'memory' || mode === 'redis' || mode === 'auto') {
      return mode;
    }
    return 'auto';
  }
}
