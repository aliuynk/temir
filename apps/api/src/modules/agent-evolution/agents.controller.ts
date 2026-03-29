import { Controller, Get, Query, UseGuards } from '@nestjs/common';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  TenantContext,
  TenantGuard,
  TenantParam,
  type TenantContextPayload,
} from '../tenant';
import { DiscoverAgentsQueryDto } from './dto/discover-agents-query.dto';
import { AgentsService } from './agents.service';

@Controller('agents')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Get('discover')
  @TenantParam('tenantId')
  async discover(
    @Query() query: DiscoverAgentsQueryDto,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    return this.agents.discover({
      ...query,
      tenantId: ctx.tenantId,
      surface: query.surface,
      supportsStreaming:
        query.supportsStreaming === undefined ? undefined : query.supportsStreaming === 'true',
      supportsInteraction:
        query.supportsInteraction === undefined
          ? undefined
          : query.supportsInteraction === 'true',
    });
  }
}
