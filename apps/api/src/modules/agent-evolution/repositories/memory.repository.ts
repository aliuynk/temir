import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';

import type { AppControlDatabase, MemoryScope } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

export interface MemoryEntryRow {
  entryId: string;
  helperId: string;
  namespace: string;
  scope: MemoryScope;
  scopeId: string;
  key: string;
  value: unknown;
  sourceRunId: string | null;
  confidence: number | null;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date | null;
}

export interface UpsertMemoryInput {
  entryId: string;
  helperId: string;
  namespace: string;
  scope: MemoryScope;
  scopeId: string;
  key: string;
  value: unknown;
  sourceRunId?: string | null;
  confidence?: number | null;
  expiresAt?: Date | null;
}

export interface FeedbackRow {
  feedbackId: string;
  runId: string;
  helperId: string;
  tenantId: string;
  actorId: string;
  type: string;
  rating: number | null;
  thumbs: string | null;
  textContent: string | null;
  corrections: unknown | null;
  createdAt: Date;
}

@Injectable()
export class MemoryRepository {
  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  async upsert(input: UpsertMemoryInput, executor?: DbOrTx): Promise<MemoryEntryRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .insertInto('agent_memories')
      .values({
        entry_id: input.entryId,
        helper_id: input.helperId,
        namespace: input.namespace,
        scope: input.scope,
        scope_id: input.scopeId,
        key: input.key,
        value: input.value as unknown,
        source_run_id: input.sourceRunId ?? null,
        confidence: input.confidence ?? null,
        expires_at: input.expiresAt ?? null,
      })
      .onConflict((oc) =>
        oc.constraint('uq_memory_key').doUpdateSet({
          value: input.value as unknown,
          source_run_id: input.sourceRunId ?? null,
          confidence: input.confidence ?? null,
          expires_at: input.expiresAt ?? null,
          updated_at: new Date(),
        }),
      )
      .returningAll()
      .executeTakeFirstOrThrow();

    return this.mapMemoryRow(row);
  }

  async findByKey(
    helperId: string,
    namespace: string,
    scope: MemoryScope,
    scopeId: string,
    key: string,
    executor?: DbOrTx,
  ): Promise<MemoryEntryRow | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('agent_memories')
      .selectAll()
      .where('helper_id', '=', helperId)
      .where('namespace', '=', namespace)
      .where('scope', '=', scope)
      .where('scope_id', '=', scopeId)
      .where('key', '=', key)
      .executeTakeFirst();

    return row ? this.mapMemoryRow(row) : null;
  }

  async listByNamespace(
    helperId: string,
    namespace: string,
    scope: MemoryScope,
    scopeId: string,
    options: { prefix?: string; limit?: number } = {},
    executor?: DbOrTx,
  ): Promise<MemoryEntryRow[]> {
    const q = (executor ?? this.db).withSchema('app_control');
    const limit = options.limit ?? 100;

    let query = q
      .selectFrom('agent_memories')
      .selectAll()
      .where('helper_id', '=', helperId)
      .where('namespace', '=', namespace)
      .where('scope', '=', scope)
      .where('scope_id', '=', scopeId);

    if (options.prefix) {
      query = query.where('key', 'like', `${options.prefix}%`);
    }

    const rows = await query.orderBy('updated_at', 'desc').limit(limit).execute();

    return rows.map((r) => this.mapMemoryRow(r));
  }

  async deleteByKey(
    helperId: string,
    namespace: string,
    scope: MemoryScope,
    scopeId: string,
    key: string,
    executor?: DbOrTx,
  ): Promise<boolean> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .deleteFrom('agent_memories')
      .where('helper_id', '=', helperId)
      .where('namespace', '=', namespace)
      .where('scope', '=', scope)
      .where('scope_id', '=', scopeId)
      .where('key', '=', key)
      .executeTakeFirst();

    return Number(result.numDeletedRows) > 0;
  }

  async deleteByScope(
    helperId: string,
    scope: MemoryScope,
    scopeId: string,
    executor?: DbOrTx,
  ): Promise<number> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .deleteFrom('agent_memories')
      .where('helper_id', '=', helperId)
      .where('scope', '=', scope)
      .where('scope_id', '=', scopeId)
      .executeTakeFirst();

    return Number(result.numDeletedRows);
  }

  async deleteExpired(executor?: DbOrTx): Promise<number> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .deleteFrom('agent_memories')
      .where('expires_at', 'is not', null)
      .where('expires_at', '<', new Date())
      .executeTakeFirst();

    return Number(result.numDeletedRows);
  }

  // ─── Feedback ─────────────────────────────────────────────────────────────

  async createFeedback(
    input: {
      feedbackId: string;
      runId: string;
      helperId: string;
      tenantId: string;
      actorId: string;
      type: string;
      rating?: number | null;
      thumbs?: string | null;
      textContent?: string | null;
      corrections?: unknown | null;
    },
    executor?: DbOrTx,
  ): Promise<FeedbackRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .insertInto('run_feedback')
      .values({
        feedback_id: input.feedbackId,
        run_id: input.runId,
        helper_id: input.helperId,
        tenant_id: input.tenantId,
        actor_id: input.actorId,
        type: input.type as any,
        rating: input.rating ?? null,
        thumbs: input.thumbs as any,
        text_content: input.textContent ?? null,
        corrections: input.corrections as unknown,
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    return this.mapFeedbackRow(row);
  }

  async listFeedbackByRun(runId: string, executor?: DbOrTx): Promise<FeedbackRow[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('run_feedback')
      .selectAll()
      .where('run_id', '=', runId)
      .orderBy('created_at', 'asc')
      .execute();

    return rows.map((r) => this.mapFeedbackRow(r));
  }

  async listFeedbackByHelper(
    helperId: string,
    tenantId: string,
    limit: number = 50,
    executor?: DbOrTx,
  ): Promise<FeedbackRow[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('run_feedback')
      .selectAll()
      .where('helper_id', '=', helperId)
      .where('tenant_id', '=', tenantId)
      .orderBy('created_at', 'desc')
      .limit(limit)
      .execute();

    return rows.map((r) => this.mapFeedbackRow(r));
  }

  private mapMemoryRow(row: any): MemoryEntryRow {
    return {
      entryId: row.entry_id,
      helperId: row.helper_id,
      namespace: row.namespace,
      scope: row.scope,
      scopeId: row.scope_id,
      key: row.key,
      value: row.value,
      sourceRunId: row.source_run_id,
      confidence: row.confidence,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    };
  }

  private mapFeedbackRow(row: any): FeedbackRow {
    return {
      feedbackId: row.feedback_id,
      runId: row.run_id,
      helperId: row.helper_id,
      tenantId: row.tenant_id,
      actorId: row.actor_id,
      type: row.type,
      rating: row.rating,
      thumbs: row.thumbs,
      textContent: row.text_content,
      corrections: row.corrections,
      createdAt: new Date(row.created_at),
    };
  }
}
