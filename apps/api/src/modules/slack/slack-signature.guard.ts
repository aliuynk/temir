import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

import { SlackService } from './slack.service';

/**
 * Guard that verifies Slack request signatures.
 *
 * All incoming requests from Slack include a signature header that we must verify
 * to ensure the request actually came from Slack and wasn't tampered with.
 *
 * @see https://api.slack.com/authentication/verifying-requests-from-slack
 */
@Injectable()
export class SlackSignatureGuard implements CanActivate {
  private readonly logger = new Logger(SlackSignatureGuard.name);

  constructor(private readonly slackService: SlackService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    const signature = request.headers['x-slack-signature'] as string | undefined;
    const timestamp = request.headers['x-slack-request-timestamp'] as string | undefined;

    if (!signature || !timestamp) {
      this.logger.warn('Missing Slack signature headers');
      throw new UnauthorizedException('Missing Slack signature headers');
    }

    // Get raw body - must be preserved by middleware
    const rawBody = (request as unknown as { rawBody?: string }).rawBody;

    if (!rawBody) {
      this.logger.error('Raw body not available - ensure raw body middleware is configured');
      throw new UnauthorizedException('Request body not available for verification');
    }

    const isValid = this.slackService.verifySignature(signature, timestamp, rawBody);

    if (!isValid) {
      this.logger.warn('Invalid Slack signature');
      throw new UnauthorizedException('Invalid Slack signature');
    }

    return true;
  }
}
