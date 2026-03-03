import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  TenantGuard,
  TenantContext,
  TenantParam,
  type TenantContextPayload,
} from '../tenant';
import { InteractionsService } from './interactions.service';

class RespondToInteractionDto {
  @IsIn(['respond', 'skip', 'abort'])
  action!: 'respond' | 'skip' | 'abort';

  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  message?: string;
}

class ListPendingInteractionsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 50;
}

@Controller('runs')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class InteractionsController {
  constructor(private readonly interactions: InteractionsService) {}

  /**
   * Respond to an active interaction on a run.
   */
  @Post(':runId/interactions/:interactionId')
  @HttpCode(200)
  @TenantParam('tenantId')
  async respondToInteraction(
    @Param('runId') runId: string,
    @Param('interactionId') interactionId: string,
    @Query('tenantId') _tenantId: string,
    @Body() body: RespondToInteractionDto,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const interaction = await this.interactions.respondToInteraction(
      runId,
      interactionId,
      ctx.tenantId,
      ctx.userId,
      'human',
      body.action,
      body.data ?? null,
      body.message,
    );

    return {
      interactionId: interaction.interactionId,
      status: interaction.status,
      action: interaction.responseAction,
      respondedAt: interaction.respondedAt?.toISOString(),
    };
  }

  /**
   * Get the currently active interaction for a run (if any).
   */
  @Get(':runId/interaction')
  @TenantParam('tenantId')
  async getActiveInteraction(
    @Param('runId') runId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const interaction = await this.interactions.getActiveInteraction(runId, ctx.tenantId);
    if (!interaction) {
      return null;
    }

    return {
      interactionId: interaction.interactionId,
      interactionName: interaction.interactionName,
      prompt: interaction.prompt,
      context: interaction.context,
      inputsSchema: interaction.inputsSchema,
      dynamicOptions: interaction.dynamicOptions,
      priority: interaction.priority,
      requiresApproval: interaction.requiresApproval,
      deadline: interaction.deadline.toISOString(),
      createdAt: interaction.createdAt.toISOString(),
    };
  }

  /**
   * List all interactions for a run.
   */
  @Get(':runId/interactions')
  @TenantParam('tenantId')
  async listRunInteractions(
    @Param('runId') runId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const interactions = await this.interactions.listInteractionsByRun(runId, ctx.tenantId);

    return {
      interactions: interactions.map((i) => ({
        interactionId: i.interactionId,
        interactionName: i.interactionName,
        status: i.status,
        prompt: i.prompt,
        priority: i.priority,
        requiresApproval: i.requiresApproval,
        responseAction: i.responseAction,
        responderType: i.responderType,
        deadline: i.deadline.toISOString(),
        createdAt: i.createdAt.toISOString(),
        respondedAt: i.respondedAt?.toISOString() ?? null,
      })),
    };
  }
}

/**
 * Tenant-level interactions endpoint (pending interactions inbox).
 */
@Controller('interactions')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class PendingInteractionsController {
  constructor(private readonly interactions: InteractionsService) {}

  @Get()
  @TenantParam('tenantId')
  async listPending(
    @Query('tenantId') _tenantId: string,
    @Query() query: ListPendingInteractionsQueryDto,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const items = await this.interactions.listPendingInteractions(
      ctx.tenantId,
      query.limit ?? 50,
    );

    return {
      interactions: items.map((i) => ({
        interactionId: i.interactionId,
        runId: i.runId,
        interactionName: i.interactionName,
        prompt: i.prompt,
        priority: i.priority,
        requiresApproval: i.requiresApproval,
        deadline: i.deadline.toISOString(),
        createdAt: i.createdAt.toISOString(),
      })),
    };
  }
}
