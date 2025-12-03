import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  UseGuards,
} from '@nestjs/common';

import { SlackService } from './slack.service';
import { SlackSignatureGuard } from './slack-signature.guard';
import type {
  SlackSlashCommand,
  SlackEventWrapper,
  SlackUrlVerification,
  SlackInteractionPayload,
  SlackResponsePayload,
} from './slack.types';

/**
 * Controller for handling incoming Slack events and interactions.
 *
 * All endpoints are protected by SlackSignatureGuard to verify
 * requests actually come from Slack.
 *
 * Endpoints:
 * - POST /v1/slack/commands - Slash command handler
 * - POST /v1/slack/events - Events API (messages, mentions, etc.)
 * - POST /v1/slack/interactions - Interactive payloads (buttons, modals)
 */
@Controller('v1/slack')
@UseGuards(SlackSignatureGuard)
export class SlackEventsController {
  private readonly logger = new Logger(SlackEventsController.name);

  constructor(private readonly slackService: SlackService) {}

  /**
   * Handle slash commands from Slack.
   *
   * Slack sends slash command payloads as URL-encoded form data.
   * We must respond within 3 seconds, then can post additional
   * responses via the response_url.
   */
  @Post('commands')
  @HttpCode(HttpStatus.OK)
  async handleCommand(@Body() command: SlackSlashCommand): Promise<SlackResponsePayload> {
    this.logger.log(
      `Received slash command: ${command.command} from ${command.user_name} in ${command.team_domain}`,
    );

    return this.slackService.handleSlashCommand(command);
  }

  /**
   * Handle Events API callbacks.
   *
   * This endpoint receives:
   * - URL verification challenges (on initial setup)
   * - Event callbacks (messages, app mentions, etc.)
   *
   * We must respond within 3 seconds with 200 OK.
   */
  @Post('events')
  @HttpCode(HttpStatus.OK)
  async handleEvent(
    @Body() body: SlackEventWrapper | SlackUrlVerification,
  ): Promise<string | { ok: true }> {
    // Handle URL verification challenge
    if (body.type === 'url_verification') {
      this.logger.log('Responding to Slack URL verification challenge');
      return (body as SlackUrlVerification).challenge;
    }

    const eventBody = body as SlackEventWrapper;
    const event = eventBody.event;

    this.logger.log(
      `Received event: ${event.type} from team ${eventBody.team_id}`,
    );

    // Process event asynchronously - just acknowledge for now
    // Real processing happens in background
    this.processEvent(eventBody).catch((err) => {
      this.logger.error(`Failed to process event ${eventBody.event_id}`, err);
    });

    return { ok: true };
  }

  /**
   * Handle interactive payloads (button clicks, modal submissions, etc.).
   *
   * Slack sends these as URL-encoded form data with a 'payload' field
   * containing JSON.
   */
  @Post('interactions')
  @HttpCode(HttpStatus.OK)
  async handleInteraction(
    @Body() body: { payload: string } | SlackInteractionPayload,
  ): Promise<SlackResponsePayload | string> {
    // Parse payload if it's a string (URL-encoded form submission)
    const payload: SlackInteractionPayload =
      typeof (body as { payload?: string }).payload === 'string'
        ? (JSON.parse((body as { payload: string }).payload) as SlackInteractionPayload)
        : (body as SlackInteractionPayload);

    this.logger.log(
      `Received interaction: ${payload.type} from ${payload.user.username} in ${payload.team.domain}`,
    );

    const response = await this.slackService.handleInteraction(payload);

    // Return empty string for no response, or the response payload
    return response ?? '';
  }

  /**
   * Process events asynchronously.
   * This runs after we've acknowledged the event to Slack.
   */
  private async processEvent(eventWrapper: SlackEventWrapper): Promise<void> {
    const event = eventWrapper.event;
    const teamId = eventWrapper.team_id;

    switch (event.type) {
      case 'app_mention':
        // Handle @mentions - trigger default helper
        this.logger.debug(`App mentioned by ${event.user} in ${event.channel}`);
        await this.slackService.handleAppMention(
          teamId,
          event.channel,
          event.user,
          event.text,
          event.thread_ts,
        );
        break;

      case 'message':
        // Handle direct messages - trigger default helper
        if (!event.subtype && event.channel.startsWith('D')) {
          this.logger.debug(`DM from ${event.user}: ${event.text}`);
          await this.slackService.handleDirectMessage(
            teamId,
            event.channel,
            event.user,
            event.text,
            event.thread_ts,
          );
        }
        break;

      case 'app_home_opened':
        // Publish app home view with helper list
        this.logger.debug(`App home opened by ${event.user}`);
        await this.slackService.publishAppHome(teamId, event.user);
        break;

      default:
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        this.logger.debug(`Unhandled event type: ${(event as any).type}`);
    }
  }
}

