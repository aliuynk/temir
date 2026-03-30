import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';

import type { AppControlDatabase } from '../../database';
import { CONTROL_DB_KYSELY } from '../../database';
import {
  InteractionsRepository,
  type CreateInteractionRecord,
  type InteractionRow,
  type RespondToInteractionInput,
} from './repositories/interactions.repository';
import { RunStatus, TerminalRunStatuses } from '../runs/domain/run-status';
import { RunsRepository } from '../runs/repositories/runs.repository';
import { RunEventsEmitter } from '../runs/run-events.emitter';
import { TemporalClient } from '../runs/temporal.client';

@Injectable()
export class InteractionsService {
  private readonly logger = new Logger(InteractionsService.name);

  constructor(
    @Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>,
    private readonly interactionsRepo: InteractionsRepository,
    private readonly runsRepo: RunsRepository,
    private readonly eventsEmitter: RunEventsEmitter,
    private readonly temporal: TemporalClient,
  ) {}

  /**
   * Record a new interaction request emitted by a running workflow.
   * Called by the Temporal activity when the workflow reaches an interaction point.
   */
  async createInteractionRequest(input: CreateInteractionRecord): Promise<InteractionRow> {
    const run = await this.runsRepo.findById(input.runId);
    if (!run) {
      throw new NotFoundException(`Run ${input.runId} not found`);
    }
    if (run.tenantId !== input.tenantId) {
      throw new ForbiddenException(
        `Run ${input.runId} does not belong to tenant ${input.tenantId}`,
      );
    }
    if (TerminalRunStatuses.has(run.status)) {
      throw new BadRequestException(`Run ${input.runId} is already terminal (${run.status})`);
    }

    const interaction = await this.db
      .transaction()
      .execute(async (tx: Transaction<AppControlDatabase>) => {
        const created = await this.interactionsRepo.create(input, tx);
        const detail = {
          type: 'interaction_requested',
          interactionId: created.interactionId,
          interactionName: created.interactionName,
          prompt: created.prompt,
          priority: created.priority,
          deadline: created.deadline.toISOString(),
        };

        await this.runsRepo.updateStatus(
          {
            runId: input.runId,
            status: RunStatus.AwaitingInteraction,
          },
          tx,
        );
        await this.runsRepo.appendEvent(input.runId, RunStatus.AwaitingInteraction, detail, tx);

        return created;
      });

    this.eventsEmitter.emit({
      runId: input.runId,
      status: RunStatus.AwaitingInteraction,
      tenantId: input.tenantId,
      timestamp: interaction.createdAt,
      detail: {
        type: 'interaction_requested',
        interactionId: interaction.interactionId,
        interactionName: interaction.interactionName,
        prompt: interaction.prompt,
        priority: interaction.priority,
        deadline: interaction.deadline.toISOString(),
      },
    });

    this.logger.log({
      msg: 'Interaction requested',
      runId: input.runId,
      interactionId: interaction.interactionId,
      interactionName: interaction.interactionName,
    });

    return interaction;
  }

  /**
   * Respond to a pending interaction.
   * Validates tenant ownership, records the response, and signals the Temporal workflow.
   */
  async respondToInteraction(
    runId: string,
    interactionId: string,
    tenantId: string,
    responderId: string,
    responderType: 'human' | 'agent',
    action: 'respond' | 'skip' | 'abort',
    data: Record<string, unknown> | null,
    message?: string,
  ): Promise<InteractionRow> {
    const run = await this.runsRepo.findById(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    if (run.tenantId !== tenantId) {
      throw new ForbiddenException(`Run ${runId} does not belong to tenant ${tenantId}`);
    }
    if (TerminalRunStatuses.has(run.status)) {
      throw new BadRequestException(`Run ${runId} is already terminal (${run.status})`);
    }

    const interaction = await this.interactionsRepo.findById(interactionId);
    if (!interaction) {
      throw new NotFoundException(`Interaction ${interactionId} not found`);
    }
    if (interaction.runId !== runId) {
      throw new BadRequestException(`Interaction ${interactionId} does not belong to run ${runId}`);
    }
    if (interaction.status !== 'pending') {
      throw new BadRequestException(`Interaction ${interactionId} is already ${interaction.status}`);
    }

    const respondInput: RespondToInteractionInput = {
      interactionId,
      responseAction: action,
      responseData: data,
      responderType,
      responderId,
    };

    // Signal the Temporal workflow to resume
    await this.temporal.signalInteractionResponse(runId, {
      interactionId,
      action,
      data: data ?? {},
      responderType,
      responderId,
      message,
    });

    const detailType = action === 'skip' ? 'interaction_skipped' : 'interaction_responded';
    const updated = await this.db
      .transaction()
      .execute(async (tx: Transaction<AppControlDatabase>) => {
        const row = await this.interactionsRepo.respond(respondInput, tx);
        const detail = {
          type: detailType,
          interactionId,
          interactionName: row.interactionName,
          action,
          responderType,
          responderId,
        };

        await this.runsRepo.updateStatus(
          {
            runId,
            status: RunStatus.Running,
          },
          tx,
        );
        await this.runsRepo.appendEvent(runId, RunStatus.Running, detail, tx);

        return row;
      });

    this.eventsEmitter.emit({
      runId,
      status: RunStatus.Running,
      tenantId,
      timestamp: new Date(),
      detail: {
        type: detailType,
        interactionId,
        interactionName: updated.interactionName,
        action,
        responderType,
        responderId,
      },
    });

    this.logger.log({
      msg: 'Interaction responded',
      runId,
      interactionId,
      action,
      responderType,
    });

    return updated;
  }

  async getActiveInteraction(runId: string, tenantId: string): Promise<InteractionRow | null> {
    const run = await this.runsRepo.findById(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    if (run.tenantId !== tenantId) {
      throw new ForbiddenException(`Run ${runId} does not belong to tenant ${tenantId}`);
    }

    return this.interactionsRepo.findActiveByRunId(runId);
  }

  async getInteractionById(
    runId: string,
    interactionId: string,
    tenantId: string,
  ): Promise<InteractionRow> {
    const run = await this.runsRepo.findById(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    if (run.tenantId !== tenantId) {
      throw new ForbiddenException(`Run ${runId} does not belong to tenant ${tenantId}`);
    }

    const interaction = await this.interactionsRepo.findById(interactionId);
    if (!interaction || interaction.runId !== runId) {
      throw new NotFoundException(`Interaction ${interactionId} not found for run ${runId}`);
    }

    return interaction;
  }

  async listInteractionsByRun(runId: string, tenantId: string): Promise<InteractionRow[]> {
    const run = await this.runsRepo.findById(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    if (run.tenantId !== tenantId) {
      throw new ForbiddenException(`Run ${runId} does not belong to tenant ${tenantId}`);
    }

    return this.interactionsRepo.listByRunId(runId);
  }

  async listPendingInteractions(tenantId: string, limit: number = 50): Promise<InteractionRow[]> {
    return this.interactionsRepo.listPendingByTenant(tenantId, limit);
  }

  async markInteractionTimedOut(
    runId: string,
    interactionId: string,
    tenantId: string,
    resumeStatus?: RunStatus.Running,
  ): Promise<void> {
    const run = await this.runsRepo.findById(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    if (run.tenantId !== tenantId) {
      throw new ForbiddenException(`Run ${runId} does not belong to tenant ${tenantId}`);
    }
    if (TerminalRunStatuses.has(run.status)) {
      throw new BadRequestException(`Run ${runId} is already terminal (${run.status})`);
    }

    const interaction = await this.interactionsRepo.findById(interactionId);
    if (!interaction) {
      throw new NotFoundException(`Interaction ${interactionId} not found`);
    }
    if (interaction.runId !== runId) {
      throw new BadRequestException(`Interaction ${interactionId} does not belong to run ${runId}`);
    }
    if (interaction.status !== 'pending') {
      throw new BadRequestException(`Interaction ${interactionId} is already ${interaction.status}`);
    }

    const timestamp = new Date();
    const detail = {
      type: 'interaction_timeout',
      interactionId,
      interactionName: interaction.interactionName,
      deadline: interaction.deadline.toISOString(),
    };

    const nextStatus = resumeStatus ?? run.status;

    await this.db.transaction().execute(async (tx: Transaction<AppControlDatabase>) => {
      await this.interactionsRepo.markTimedOut(interactionId, tx);
      if (resumeStatus) {
        await this.runsRepo.updateStatus(
          {
            runId,
            status: resumeStatus,
          },
          tx,
        );
      }
      await this.runsRepo.appendEvent(runId, nextStatus, detail, tx);
    });

    this.eventsEmitter.emit({
      runId,
      status: nextStatus,
      tenantId,
      timestamp,
      detail,
    });

    this.logger.log({
      msg: 'Interaction timed out',
      runId,
      interactionId,
      nextStatus,
    });
  }
}
