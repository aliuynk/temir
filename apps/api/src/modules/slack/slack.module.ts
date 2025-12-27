import type { NestModule, MiddlewareConsumer } from '@nestjs/common';
import { Module, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import type { Request, Response, NextFunction } from 'express';

import { SlackService } from './slack.service';
import { DatabaseModule } from '../../database';
import { AuthModule } from '../auth/auth.module';
import { RunsModule } from '../runs/runs.module';
import { TenantModule } from '../tenant';
import { SlackEventsRepository } from './repositories/slack-events.repository';
import { SlackHelperInstallsRepository } from './repositories/slack-helper-installs.repository';
import { SlackInstallationsRepository } from './repositories/slack-installations.repository';
import { SlackEventsController } from './slack-events.controller';
import { SlackManagementController } from './slack-management.controller';
import { SlackOAuthController } from './slack-oauth.controller';
import { SlackSignatureGuard } from './slack-signature.guard';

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
 * SlackModule provides Slack integration for Temir.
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
  imports: [ConfigModule, DatabaseModule, AuthModule, TenantModule, RunsModule],
  controllers: [SlackOAuthController, SlackEventsController, SlackManagementController],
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
