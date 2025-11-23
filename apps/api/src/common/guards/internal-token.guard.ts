import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

const HEADER_NAME = 'x-ac-internal-token';

@Injectable()
export class InternalTokenGuard implements CanActivate {
  private readonly logger = new Logger(InternalTokenGuard.name);
  private readonly expectedToken: string;

  constructor(private readonly config: ConfigService) {
    const token = this.config.get<string>('INTERNAL_API_TOKEN');
    if (!token) {
      this.logger.warn(
        'INTERNAL_API_TOKEN is not configured. Falling back to "dev-internal-token" for local development. Override this in production.',
      );
      // No warning for missing token in dev, as it's expected to fall back.
    }
    this.expectedToken = token ?? 'dev-internal-token';
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const presentedToken = request.header(HEADER_NAME) ?? request.header('x-internal-token');

    if (!presentedToken) {
      throw new ForbiddenException('Missing internal token header');
    }

    if (presentedToken !== this.expectedToken) {
      throw new ForbiddenException('Invalid internal token');
    }

    return true;
  }
}
