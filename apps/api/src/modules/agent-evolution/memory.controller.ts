import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';

import type { MemoryScope } from '../../database';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  TenantGuard,
  TenantContext,
  TenantParam,
  type TenantContextPayload,
} from '../tenant';
import { MemoryService } from './memory.service';

class UpsertMemoryDto {
  namespace!: string;
  key!: string;
  value: unknown;
  confidence?: number;
  ttlSeconds?: number;
}

class SubmitFeedbackDto {
  type!: string;
  rating?: number;
  thumbs?: string;
  text?: string;
  corrections?: Record<string, unknown>;
}

/**
 * Memory CRUD endpoints.
 */
@Controller('helpers/:helperId/memory')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class MemoryController {
  constructor(private readonly memoryService: MemoryService) {}

  @Get()
  @TenantParam('tenantId')
  async listOrGet(
    @Param('helperId') helperId: string,
    @Query('tenantId') _tenantId: string,
    @Query('namespace') namespace: string,
    @Query('key') key: string | undefined,
    @Query('scope') scope: string | undefined,
    @Query('prefix') prefix: string | undefined,
    @Query('limit') limit: string | undefined,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const resolvedScope = (scope ?? 'tenant') as MemoryScope;
    const scopeId = resolvedScope === 'tenant' ? ctx.tenantId : ctx.userId;

    if (key) {
      const entry = await this.memoryService.getMemory(
        helperId, namespace, resolvedScope, scopeId, key,
      );
      if (!entry) {
        return { value: null };
      }
      return {
        entryId: entry.entryId,
        key: entry.key,
        value: entry.value,
        confidence: entry.confidence,
        updatedAt: entry.updatedAt.toISOString(),
      };
    }

    const entries = await this.memoryService.listMemory(
      helperId, namespace, resolvedScope, scopeId,
      { prefix, limit: limit ? parseInt(limit, 10) : 100 },
    );

    return {
      entries: entries.map((e) => ({
        entryId: e.entryId,
        key: e.key,
        value: e.value,
        confidence: e.confidence,
        updatedAt: e.updatedAt.toISOString(),
        expiresAt: e.expiresAt?.toISOString() ?? null,
      })),
    };
  }

  @Put()
  @TenantParam('tenantId')
  async upsert(
    @Param('helperId') helperId: string,
    @Query('tenantId') _tenantId: string,
    @Body() body: UpsertMemoryDto,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const entry = await this.memoryService.setMemory(
      helperId,
      body.namespace,
      'tenant',
      ctx.tenantId,
      body.key,
      body.value,
      { confidence: body.confidence, ttlSeconds: body.ttlSeconds },
    );

    return {
      entryId: entry.entryId,
      key: entry.key,
      updatedAt: entry.updatedAt.toISOString(),
    };
  }

  @Delete()
  @HttpCode(200)
  @TenantParam('tenantId')
  async delete(
    @Param('helperId') helperId: string,
    @Query('tenantId') _tenantId: string,
    @Query('namespace') namespace: string | undefined,
    @Query('key') key: string | undefined,
    @Query('scope') scope: string | undefined,
    @Query('scopeId') scopeId: string | undefined,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const resolvedScope = (scope ?? 'tenant') as MemoryScope;
    const resolvedScopeId = scopeId ?? ctx.tenantId;

    if (key && namespace) {
      const deleted = await this.memoryService.deleteMemory(
        helperId, namespace, resolvedScope, resolvedScopeId, key,
      );
      return { deleted };
    }

    const count = await this.memoryService.deleteByScope(
      helperId, resolvedScope, resolvedScopeId,
    );
    return { deletedCount: count };
  }
}

/**
 * Feedback endpoints on runs.
 */
@Controller('runs/:runId/feedback')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class FeedbackController {
  constructor(private readonly memoryService: MemoryService) {}

  @Post()
  @TenantParam('tenantId')
  async submit(
    @Param('runId') runId: string,
    @Query('tenantId') _tenantId: string,
    @Body() body: SubmitFeedbackDto,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const feedback = await this.memoryService.submitFeedback(
      runId,
      ctx.tenantId,
      ctx.userId,
      {
        type: body.type,
        rating: body.rating,
        thumbs: body.thumbs,
        text: body.text,
        corrections: body.corrections,
      },
    );

    return {
      feedbackId: feedback.feedbackId,
      type: feedback.type,
      createdAt: feedback.createdAt.toISOString(),
    };
  }

  @Get()
  @TenantParam('tenantId')
  async list(
    @Param('runId') runId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const items = await this.memoryService.getFeedbackByRun(runId, ctx.tenantId);

    return {
      feedback: items.map((f) => ({
        feedbackId: f.feedbackId,
        type: f.type,
        rating: f.rating,
        thumbs: f.thumbs,
        text: f.textContent,
        corrections: f.corrections,
        actorId: f.actorId,
        createdAt: f.createdAt.toISOString(),
      })),
    };
  }
}
