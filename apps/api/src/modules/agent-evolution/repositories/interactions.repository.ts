import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';

import type { AppControlDatabase, InteractionStatus } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

export interface CreateInteractionRecord {
  interactionId: string;
  runId: string;
  tenantId: string;
  interactionName: string;
  prompt: string | null;
  context: Record<string, unknown> | null;
  inputsSchema: unknown[];
  dynamicOptions: Record<string, unknown[]> | null;
  priority: 'low' | 'normal' | 'high' | 'critical';
  requiresApproval: boolean;
  sequence: number;
  deadline: Date;
}

export interface RespondToInteractionInput {
  interactionId: string;
  responseAction: 'respond' | 'skip' | 'abort';
  responseData: Record<string, unknown> | null;
  responderType: 'human' | 'agent';
  responderId: string;
}

export interface InteractionRow {
  interactionId: string;
  runId: string;
  tenantId: string;
  interactionName: string;
  status: InteractionStatus;
  prompt: string | null;
  context: Record<string, unknown> | null;
  inputsSchema: unknown[];
  dynamicOptions: Record<string, unknown[]> | null;
  responseData: Record<string, unknown> | null;
  responseAction: string | null;
  responderType: string | null;
  responderId: string | null;
  priority: string;
  requiresApproval: boolean;
  sequence: number;
  deadline: Date;
  createdAt: Date;
  respondedAt: Date | null;
}

@Injectable()
export class InteractionsRepository {
  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  async create(record: CreateInteractionRecord, executor?: DbOrTx): Promise<InteractionRow> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .insertInto('run_interactions')
      .values({
        interaction_id: record.interactionId,
        run_id: record.runId,
        tenant_id: record.tenantId,
        interaction_name: record.interactionName,
        status: 'pending',
        prompt: record.prompt,
        context: record.context as unknown,
        inputs_schema: record.inputsSchema as unknown,
        dynamic_options: record.dynamicOptions as unknown,
        priority: record.priority,
        requires_approval: record.requiresApproval,
        sequence: record.sequence,
        deadline: record.deadline,
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    return this.mapRow(row);
  }

  async respond(input: RespondToInteractionInput, executor?: DbOrTx): Promise<InteractionRow> {
    const q = (executor ?? this.db).withSchema('app_control');
    const status: InteractionStatus =
      input.responseAction === 'skip' ? 'skipped' : 'responded';

    const row = await q
      .updateTable('run_interactions')
      .set({
        status,
        response_action: input.responseAction,
        response_data: input.responseData as unknown,
        responder_type: input.responderType,
        responder_id: input.responderId,
        responded_at: new Date(),
      })
      .where('interaction_id', '=', input.interactionId)
      .where('status', '=', 'pending')
      .returningAll()
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException(
        `Interaction ${input.interactionId} not found or already resolved`,
      );
    }

    return this.mapRow(row);
  }

  async markTimedOut(interactionId: string, executor?: DbOrTx): Promise<void> {
    const q = (executor ?? this.db).withSchema('app_control');

    await q
      .updateTable('run_interactions')
      .set({ status: 'timed_out' })
      .where('interaction_id', '=', interactionId)
      .where('status', '=', 'pending')
      .execute();
  }

  async findById(interactionId: string, executor?: DbOrTx): Promise<InteractionRow | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('run_interactions')
      .selectAll()
      .where('interaction_id', '=', interactionId)
      .executeTakeFirst();

    return row ? this.mapRow(row) : null;
  }

  async findActiveByRunId(runId: string, executor?: DbOrTx): Promise<InteractionRow | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('run_interactions')
      .selectAll()
      .where('run_id', '=', runId)
      .where('status', '=', 'pending')
      .orderBy('sequence', 'desc')
      .limit(1)
      .executeTakeFirst();

    return row ? this.mapRow(row) : null;
  }

  async listByRunId(runId: string, executor?: DbOrTx): Promise<InteractionRow[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('run_interactions')
      .selectAll()
      .where('run_id', '=', runId)
      .orderBy('sequence', 'asc')
      .execute();

    return rows.map((r) => this.mapRow(r));
  }

  async listPendingByTenant(
    tenantId: string,
    limit: number = 50,
    executor?: DbOrTx,
  ): Promise<InteractionRow[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('run_interactions')
      .selectAll()
      .where('tenant_id', '=', tenantId)
      .where('status', '=', 'pending')
      .orderBy('created_at', 'desc')
      .limit(limit)
      .execute();

    return rows.map((r) => this.mapRow(r));
  }

  private mapRow(row: any): InteractionRow {
    return {
      interactionId: row.interaction_id,
      runId: row.run_id,
      tenantId: row.tenant_id,
      interactionName: row.interaction_name,
      status: row.status,
      prompt: row.prompt,
      context: (row.context as Record<string, unknown>) ?? null,
      inputsSchema: (row.inputs_schema as unknown[]) ?? [],
      dynamicOptions: (row.dynamic_options as Record<string, unknown[]>) ?? null,
      responseData: (row.response_data as Record<string, unknown>) ?? null,
      responseAction: row.response_action,
      responderType: row.responder_type,
      responderId: row.responder_id,
      priority: row.priority,
      requiresApproval: row.requires_approval,
      sequence: row.sequence,
      deadline: new Date(row.deadline),
      createdAt: new Date(row.created_at),
      respondedAt: row.responded_at ? new Date(row.responded_at) : null,
    };
  }
}
