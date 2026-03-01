import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { RunStatus } from '../runs/domain/run-status';
import { RunEventsEmitter } from '../runs/run-events.emitter';
import { RunsRepository } from '../runs/repositories/runs.repository';
import { TemporalClient } from '../runs/temporal.client';
import {
  InteractionsRepository,
  type CreateInteractionRecord,
  type InteractionRow,
  type RespondToInteractionInput,
} from './repositories/interactions.repository';

@Injectable()
export class InteractionsService {
  private readonly logger = new Logger(InteractionsService.name);

  constructor(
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
    const interaction = await this.interactionsRepo.create(input);

    this.eventsEmitter.emit({
      runId: input.runId,
      status: RunStatus.AwaitingInteraction,
      tenantId: input.tenantId,
      timestamp: new Date(),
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

    const updated = await this.interactionsRepo.respond(respondInput);

    // Signal the Temporal workflow to resume
    await this.temporal.signalInteractionResponse(runId, {
      interactionId,
      action,
      data: data ?? {},
      responderType,
      responderId,
      message,
    });

    this.eventsEmitter.emit({
      runId,
      status: RunStatus.Running,
      tenantId,
      timestamp: new Date(),
      detail: {
        type: 'interaction_responded',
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
}
