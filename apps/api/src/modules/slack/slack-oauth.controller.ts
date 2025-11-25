import {
  Controller,
  Get,
  Query,
  Res,
  UseGuards,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { TenantGuard, TenantId, UserId } from '../tenant';

import { SlackService } from './slack.service';

/**
 * OAuth flow controller for Slack app installation.
 *
 * Flow:
 * 1. User clicks "Add to Slack" button -> GET /v1/slack/oauth/authorize
 * 2. User is redirected to Slack OAuth flow
 * 3. After approval, Slack redirects to GET /v1/slack/oauth/callback
 * 4. We exchange code for tokens and store installation
 * 5. User is redirected to success page
 */
@Controller('v1/slack/oauth')
export class SlackOAuthController {
  private readonly logger = new Logger(SlackOAuthController.name);
  private readonly consoleUrl: string;

  constructor(
    private readonly slackService: SlackService,
    private readonly config: ConfigService,
  ) {
    this.consoleUrl = this.config.get('CONSOLE_URL') || 'http://localhost:5173';
  }

  /**
   * Initiate OAuth flow.
   * This endpoint requires authentication and tenant context.
   */
  @Get('authorize')
  @UseGuards(ClerkAuthGuard, TenantGuard)
  async authorize(
    @TenantId() tenantId: string,
    @UserId() userId: string,
    @Res() res: Response,
  ) {
    this.logger.log(`Initiating Slack OAuth for tenant ${tenantId}, user ${userId}`);

    const authUrl = this.slackService.generateAuthUrl(tenantId, userId);

    return res.redirect(authUrl);
  }

  /**
   * OAuth callback from Slack.
   * This endpoint is public (no auth) since Slack redirects here after OAuth.
   * State parameter contains encrypted tenant/user info.
   */
  @Get('callback')
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Res() res: Response,
  ) {
    // Handle errors
    if (error) {
      this.logger.warn(`Slack OAuth error: ${error}`);
      return res.redirect(
        `${this.consoleUrl}/settings/integrations?slack=error&message=${encodeURIComponent(error)}`,
      );
    }

    if (!code || !state) {
      throw new BadRequestException('Missing code or state parameter');
    }

    try {
      const installation = await this.slackService.handleOAuthCallback(code, state);

      this.logger.log(
        `Slack OAuth completed: team=${installation.teamName} (${installation.teamId})`,
      );

      // Redirect to console with success
      return res.redirect(
        `${this.consoleUrl}/settings/integrations?slack=success&team=${encodeURIComponent(installation.teamName)}`,
      );
    } catch (err) {
      this.logger.error('Slack OAuth callback failed', err);

      const message = err instanceof Error ? err.message : 'Unknown error';
      return res.redirect(
        `${this.consoleUrl}/settings/integrations?slack=error&message=${encodeURIComponent(message)}`,
      );
    }
  }
}

