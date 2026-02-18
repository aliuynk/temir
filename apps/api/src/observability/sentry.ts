import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/node';

@Injectable()
export class SentryService {
  private readonly logger = new Logger(SentryService.name);
  private initialized = false;

  init() {
    const dsn = process.env.SENTRY_DSN;
    if (!dsn) {
      this.logger.log('Sentry not initialized: SENTRY_DSN not set');
      return;
    }

    Sentry.init({
      dsn,
      environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
      release: process.env.SENTRY_RELEASE,
      tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.05),
      profilesSampleRate: Number(process.env.SENTRY_PROFILES_SAMPLE_RATE ?? 0),
      // We bootstrap OpenTelemetry ourselves in observability/otel.ts.
      // Avoid duplicate global provider registration and preserve our exporter pipeline.
      skipOpenTelemetrySetup: true,
      enabled: true,
    });

    this.initialized = true;
    this.logger.log('Sentry initialized');
  }

  async shutdown(timeoutMs = 2000) {
    if (this.initialized) {
      await Sentry.close(timeoutMs);
    }
  }
}
