import type { ExecutionContext } from '@nestjs/common';
import { createParamDecorator } from '@nestjs/common';

import type { IntegrationKeyAuthContext, IntegrationKeyRequest } from './integration-key.guard';

export const IntegrationKeyContext = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): IntegrationKeyAuthContext | undefined => {
    const request = ctx.switchToHttp().getRequest<IntegrationKeyRequest>();
    return request.integrationKey;
  },
);

