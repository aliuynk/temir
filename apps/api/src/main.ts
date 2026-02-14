import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';

import { buildApiAccessGateConfig, shouldBlockPublicApiRequest } from './common/access-gate';
import { AppModule } from './modules/app.module';
import { shutdownObservability, startObservability } from './observability/otel';
import { SentryService } from './observability/sentry';

/**
 * CORS origin validator that supports:
 * - localhost with any subdomain (e.g., cosmos.localhost:3000)
 * - Configured WEB_ORIGIN for production
 * - Multiple origins via comma-separated WEB_ORIGIN
 */
function createCorsOriginValidator(): (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
) => void {
  const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
  const allowedOrigins = webOrigin.split(',').map((o) => o.trim());

  // Pattern for localhost with optional subdomain and port
  // Matches: http://localhost:3000, http://cosmos.localhost:3000, etc.
  const localhostPattern = /^https?:\/\/([a-z0-9-]+\.)?localhost(:\d+)?$/i;

  return (origin, callback) => {
    // Allow requests with no origin (e.g., server-to-server, curl, Postman)
    if (!origin) {
      callback(null, true);
      return;
    }

    // Check if origin matches localhost pattern (supports subdomains)
    if (localhostPattern.test(origin)) {
      callback(null, true);
      return;
    }

    // Check against explicitly allowed origins
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    // Check for wildcard subdomain patterns in allowed origins
    // e.g., WEB_ORIGIN=*.temir.ai matches console.temir.ai
    for (const allowed of allowedOrigins) {
      if (allowed.startsWith('*.')) {
        const domain = allowed.slice(2); // Remove '*.'
        try {
          const originUrl = new URL(origin);
          const hostname = originUrl.hostname.toLowerCase();
          const normalizedDomain = domain.toLowerCase();
          if (hostname === normalizedDomain || hostname.endsWith(`.${normalizedDomain}`)) {
            callback(null, true);
            return;
          }
        } catch {
          // If origin is not a valid URL, treat it as not allowed.
        }
      }
    }

    callback(new Error(`Origin ${origin} not allowed by CORS`));
  };
}

async function bootstrap() {
  // Initialize OpenTelemetry (no-op if OTEL_ENABLED is not set).
  await startObservability();
  const sentry = new SentryService();
  sentry.init();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.use(helmet());
  const apiAccessGate = buildApiAccessGateConfig();
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (shouldBlockPublicApiRequest(apiAccessGate, req.headers.host, req.originalUrl)) {
      res.status(503).json({
        statusCode: 503,
        error: 'Service Unavailable',
        message: 'Temir API is in private preview. Public API access is not available yet.',
      });
      return;
    }
    next();
  });
  // Keep infrastructure health checks stable and versionless (K8s probes, LB checks, etc.).
  app.setGlobalPrefix('v1', {
    exclude: [{ path: 'health', method: RequestMethod.ALL }],
  });
  app.enableCors({
    origin: createCorsOriginValidator(),
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true, // Required for cookies/auth across subdomains
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      forbidNonWhitelisted: false,
    }),
  );
  const port = process.env.PORT ? Number(process.env.PORT) : 4000;
  await app.listen(port);

  const graceful = async () => {
    await app.close();
    await shutdownObservability();
    await sentry.shutdown();
    process.exit(0);
  };

  process.on('SIGTERM', graceful);
  process.on('SIGINT', graceful);
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
