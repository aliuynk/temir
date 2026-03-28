import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Injectable, UnauthorizedException } from '@nestjs/common';

import { AuthService } from './auth.service';

@Injectable()
export class ClerkAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;
    const queryToken =
      typeof request.query?.token === 'string' ? request.query.token : undefined;

    if (!authHeader && !queryToken) {
      throw new UnauthorizedException('Missing authentication token');
    }

    const token = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : queryToken;
    if (!token) {
      throw new UnauthorizedException('Missing or invalid authentication token');
    }

    try {
      const payload = await this.authService.verifyToken(token);
      // Attach user to request object
      request.user = payload;
      return true;
    } catch (error) {
      throw new UnauthorizedException('Invalid token');
    }
  }
}
