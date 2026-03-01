import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { MemoryScope } from '../../database';
import { RunsRepository } from '../runs/repositories/runs.repository';
import {
  MemoryRepository,
  type FeedbackRow,
  type MemoryEntryRow,
} from './repositories/memory.repository';

@Injectable()
export class MemoryService {
  private readonly logger = new Logger(MemoryService.name);

  constructor(
    private readonly memoryRepo: MemoryRepository,
    private readonly runsRepo: RunsRepository,
  ) {}

  // ─── Memory Operations ────────────────────────────────────────────────────

  async getMemory(
    helperId: string,
    namespace: string,
    scope: MemoryScope,
    scopeId: string,
    key: string,
  ): Promise<MemoryEntryRow | null> {
    return this.memoryRepo.findByKey(helperId, namespace, scope, scopeId, key);
  }

  async setMemory(
    helperId: string,
    namespace: string,
    scope: MemoryScope,
    scopeId: string,
    key: string,
    value: unknown,
    options: { sourceRunId?: string; confidence?: number; ttlSeconds?: number } = {},
  ): Promise<MemoryEntryRow> {
    const expiresAt =
      options.ttlSeconds && options.ttlSeconds > 0
        ? new Date(Date.now() + options.ttlSeconds * 1000)
        : null;

    return this.memoryRepo.upsert({
      entryId: `mem_${randomUUID()}`,
      helperId,
      namespace,
      scope,
      scopeId,
      key,
      value,
      sourceRunId: options.sourceRunId ?? null,
      confidence: options.confidence ?? null,
      expiresAt,
    });
  }

  async deleteMemory(
    helperId: string,
    namespace: string,
    scope: MemoryScope,
    scopeId: string,
    key: string,
  ): Promise<boolean> {
    return this.memoryRepo.deleteByKey(helperId, namespace, scope, scopeId, key);
  }

  async listMemory(
    helperId: string,
    namespace: string,
    scope: MemoryScope,
    scopeId: string,
    options: { prefix?: string; limit?: number } = {},
  ): Promise<MemoryEntryRow[]> {
    return this.memoryRepo.listByNamespace(helperId, namespace, scope, scopeId, options);
  }

  /**
   * Bulk delete for GDPR right-to-erasure.
   */
  async deleteByScope(
    helperId: string,
    scope: MemoryScope,
    scopeId: string,
  ): Promise<number> {
    const count = await this.memoryRepo.deleteByScope(helperId, scope, scopeId);
    this.logger.log({
      msg: 'Memory bulk deleted',
      helperId,
      scope,
      scopeId,
      deletedCount: count,
    });
    return count;
  }

  /**
   * Cleanup expired memory entries. Intended for scheduled execution.
   */
  async cleanupExpired(): Promise<number> {
    const count = await this.memoryRepo.deleteExpired();
    if (count > 0) {
      this.logger.log({ msg: 'Expired memories cleaned up', deletedCount: count });
    }
    return count;
  }

  // ─── Feedback Operations ──────────────────────────────────────────────────

  async submitFeedback(
    runId: string,
    tenantId: string,
    actorId: string,
    input: {
      type: string;
      rating?: number;
      thumbs?: string;
      text?: string;
      corrections?: Record<string, unknown>;
    },
  ): Promise<FeedbackRow> {
    const run = await this.runsRepo.findById(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    if (run.tenantId !== tenantId) {
      throw new ForbiddenException(`Run ${runId} does not belong to tenant ${tenantId}`);
    }

    if (input.type === 'rating' && (input.rating == null || input.rating < 1 || input.rating > 5)) {
      throw new BadRequestException('Rating must be between 1 and 5');
    }
    if (input.type === 'thumbs' && input.thumbs !== 'up' && input.thumbs !== 'down') {
      throw new BadRequestException('Thumbs must be "up" or "down"');
    }

    const feedback = await this.memoryRepo.createFeedback({
      feedbackId: `fb_${randomUUID()}`,
      runId,
      helperId: run.helperId,
      tenantId,
      actorId,
      type: input.type,
      rating: input.rating,
      thumbs: input.thumbs,
      textContent: input.text,
      corrections: input.corrections,
    });

    this.logger.log({
      msg: 'Feedback submitted',
      runId,
      feedbackId: feedback.feedbackId,
      type: input.type,
    });

    return feedback;
  }

  async getFeedbackByRun(runId: string, tenantId: string): Promise<FeedbackRow[]> {
    const run = await this.runsRepo.findById(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    if (run.tenantId !== tenantId) {
      throw new ForbiddenException(`Run ${runId} does not belong to tenant ${tenantId}`);
    }

    return this.memoryRepo.listFeedbackByRun(runId);
  }

  async getFeedbackByHelper(
    helperId: string,
    tenantId: string,
    limit: number = 50,
  ): Promise<FeedbackRow[]> {
    return this.memoryRepo.listFeedbackByHelper(helperId, tenantId, limit);
  }
}
