import * as Sentry from '@sentry/node';

export async function startSentry() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return null;

  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    release: process.env.SENTRY_RELEASE,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.05),
    profilesSampleRate: Number(process.env.SENTRY_PROFILES_SAMPLE_RATE ?? 0),
    // OTEL is initialized separately for worker pipelines.
    // Keep Sentry from re-registering global OTEL providers.
    skipOpenTelemetrySetup: true,
  });

  return Sentry;
}

export async function shutdownSentry(timeoutMs = 2000) {
  await Sentry.close(timeoutMs);
}
