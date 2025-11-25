import { Module, NestModule, MiddlewareConsumer, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import type { Request, Response, NextFunction } from 'express';

import { DatabaseModule } from '../../database';
import { AuthModule } from '../auth/auth.module';
import { TenantModule } from '../tenant';
import { RunsModule } from '../runs/runs.module';

import { SlackService } from './slack.service';
import { SlackInstallationsRepository } from './repositories/slack-installations.repository';
import { SlackHelperInstallsRepository } from './repositories/slack-helper-installs.repository';
import { SlackEventsRepository } from './repositories/slack-events.repository';
import { SlackSignatureGuard } from './slack-signature.guard';
import { SlackOAuthController } from './slack-oauth.controller';
import { SlackEventsController } from './slack-events.controller';
import { SlackManagementController } from './slack-management.controller';

/**
 * Middleware to preserve raw body for Slack signature verification.
 *
 * Slack requires us to verify the signature using the raw request body.
 * This middleware intercepts the body parsing and stores the raw string.
 */
function rawBodyMiddleware(req: Request, _res: Response, next: NextFunction) {
  // Skip if body already parsed
  if ((req as { rawBody?: string }).rawBody) {
    return next();
  }

  let data = '';
  req.setEncoding('utf8');

  req.on('data', (chunk: string) => {
    data += chunk;
  });

  req.on('end', () => {
    (req as { rawBody?: string }).rawBody = data;
    next();
  });
}

/**
 * SlackModule provides Slack integration for Agent Commons.
 *
 * Features:
 * - OAuth flow for Slack app installation
 * - Slash command handling
 * - Events API integration
 * - Interactive message handling
 * - Helper configuration per workspace
 *
 * Architecture:
 * - SlackOAuthController: OAuth install/callback flow
 * - SlackEventsController: Commands, events, interactions
 * - SlackManagementController: Configuration API
 * - SlackService: Core business logic
 * - Repositories: Data access layer
 */
@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    AuthModule,
    TenantModule,
    RunsModule,
  ],
  controllers: [
    SlackOAuthController,
    SlackEventsController,
    SlackManagementController,
  ],
  providers: [
    SlackService,
    SlackInstallationsRepository,
    SlackHelperInstallsRepository,
    SlackEventsRepository,
    SlackSignatureGuard,
  ],
  exports: [SlackService],
})
export class SlackModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Apply raw body middleware to Slack event endpoints
    // These need the raw body for signature verification
    consumer
      .apply(rawBodyMiddleware)
      .forRoutes(
        { path: 'v1/slack/commands', method: RequestMethod.POST },
        { path: 'v1/slack/events', method: RequestMethod.POST },
        { path: 'v1/slack/interactions', method: RequestMethod.POST },
      );
  }
}

