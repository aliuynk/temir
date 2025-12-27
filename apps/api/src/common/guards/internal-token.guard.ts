import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

const HEADER_NAME = 'x-temir-internal-token';

@Injectable()
export class InternalTokenGuard implements CanActivate {
  private readonly logger = new Logger(InternalTokenGuard.name);
  private readonly expectedToken: string;

  constructor(private readonly config: ConfigService) {
    const token = this.config.get<string>('INTERNAL_API_TOKEN');
    const nodeEnv = this.config.get<string>('NODE_ENV') || process.env.NODE_ENV;
    const isProduction = nodeEnv === 'production';

    if (isProduction && (!token || token === 'dev-internal-token')) {
      const errorMessage =
        'FATAL: INTERNAL_API_TOKEN must be configured in production and must not be "dev-internal-token". ' +
        'Refusing to start with an insecure internal token.';
      this.logger.error(errorMessage);
      throw new Error(errorMessage);
    }

    if (!token) {
      this.logger.warn(
        'INTERNAL_API_TOKEN is not configured. Falling back to "dev-internal-token" for local development. ' +
          'Override this in production.',
      );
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
