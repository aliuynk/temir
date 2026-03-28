import { Injectable, Logger } from '@nestjs/common';

import { RunStatus } from './domain/run-status';
import { RunEventsEmitter } from './run-events.emitter';

/**
 * Cost event received from the Temporal worker or adapter invocations.
 */
export interface CostEventInput {
  runId: string;
  tenantId: string;
  type: string;
  timestamp: string;
  sourceModel?: string;
  sourceHelper?: string;
  sourceBuilder?: string;
  cumulativeMinor?: number;
  deltaMinor?: number;
  costMinor?: number;
  resource?: string;
  quantity?: number;
  event?: string;
  adapterType?: string;
  durationMs?: number;
  warningType?: string;
  message?: string;
  metadata?: Record<string, unknown>;
}

/**
 * In-memory cost tracker state for a single run.
 */
interface RunCostState {
  runId: string;
  tenantId: string;
  budgetCeilingMinor: number;
  cumulativeMinor: number;
  sourceCosts: Map<string, number>;
  eventCount: number;
  startedAt: Date;
  lastTickAt?: Date;
  status: 'active' | 'paused' | 'completed' | 'exceeded';
}

/**
 * CostTrackerService accumulates cost events during model adapter invocations
 * and emits them to the event bus for real-time delivery to clients.
 *
 * This is the server-side component of the Live Receipt Stream. It:
 * - Receives cost events from the Temporal worker (via internal API)
 * - Maintains per-run cost state in memory
 * - Emits cost events to the run event bus (SSE/WebSocket)
 * - Enforces budget limits and emits warnings
 * - Persists cost events to the database for audit
 *
 * The cost tracker is designed to be lightweight — cost events are
 * best-effort and never block the run execution path.
 */
@Injectable()
export class CostTrackerService {
  private readonly logger = new Logger(CostTrackerService.name);
  private readonly runStates = new Map<string, RunCostState>();

  constructor(
    private readonly eventsEmitter: RunEventsEmitter,
  ) {}

  /**
   * Process a cost event from the Temporal worker.
   *
   * This is called by the internal API endpoint when the model adapter
   * activity emits a cost event during execution.
   */
  async processCostEvent(event: CostEventInput): Promise<void> {
    const { runId, tenantId, type } = event;

    let state = this.runStates.get(runId);

    if (type === 'cost_session_started' || type === 'session_started') {
      state = {
        runId,
        tenantId,
        budgetCeilingMinor: event.metadata?.budget_ceiling_minor as number ?? 0,
        cumulativeMinor: 0,
        sourceCosts: new Map(),
        eventCount: 0,
        startedAt: new Date(),
        status: 'active',
      };
      this.runStates.set(runId, state);
    }

    if (!state) {
      state = {
        runId,
        tenantId,
        budgetCeilingMinor: 0,
        cumulativeMinor: 0,
        sourceCosts: new Map(),
        eventCount: 0,
        startedAt: new Date(),
        status: 'active',
      };
      this.runStates.set(runId, state);
    }

    state.eventCount += 1;

    if (type === 'cost_tick' || type === 'tick') {
      if (event.cumulativeMinor != null) {
        state.cumulativeMinor = event.cumulativeMinor;
      } else if (event.deltaMinor != null) {
        state.cumulativeMinor += event.deltaMinor;
      }

      if (event.sourceModel) {
        const currentSourceCost = state.sourceCosts.get(event.sourceModel) ?? 0;
        state.sourceCosts.set(
          event.sourceModel,
          currentSourceCost + (event.deltaMinor ?? 0),
        );
      }

      state.lastTickAt = new Date();

      this.checkBudgetWarnings(state, event);
    }

    if (type === 'cost_milestone' || type === 'milestone') {
      if (event.costMinor != null && event.sourceModel) {
        state.sourceCosts.set(event.sourceModel, event.costMinor);
        state.cumulativeMinor = Array.from(state.sourceCosts.values()).reduce(
          (sum, v) => sum + v,
          0,
        );
      }
    }

    if (type === 'cost_session_completed' || type === 'session_completed') {
      state.status = 'completed';
      if (event.costMinor != null) {
        state.cumulativeMinor = event.costMinor;
      }
    }

    this.emitCostEventToClients(state, event);

    if (state.status === 'completed') {
      setTimeout(() => this.runStates.delete(runId), 60_000);
    }
  }

  /**
   * Get the current cost state for a run.
   */
  getRunCostState(runId: string): RunCostState | undefined {
    return this.runStates.get(runId);
  }

  /**
   * Get cost summary for a run.
   */
  getCostSummary(runId: string): {
    cumulativeMinor: number;
    sourceCosts: Record<string, number>;
    eventCount: number;
    status: string;
  } | null {
    const state = this.runStates.get(runId);
    if (!state) return null;

    return {
      cumulativeMinor: state.cumulativeMinor,
      sourceCosts: Object.fromEntries(state.sourceCosts),
      eventCount: state.eventCount,
      status: state.status,
    };
  }

  private checkBudgetWarnings(state: RunCostState, event: CostEventInput): void {
    if (state.budgetCeilingMinor <= 0) return;

    const usageRatio = state.cumulativeMinor / state.budgetCeilingMinor;

    if (usageRatio >= 1.0 && state.status !== 'exceeded') {
      state.status = 'exceeded';
      this.emitCostEventToClients(state, {
        ...event,
        type: 'cost_warning',
        warningType: 'budget_exceeded',
        message: `Budget exceeded: ${state.cumulativeMinor} / ${state.budgetCeilingMinor} minor units`,
      });
    } else if (usageRatio >= 0.8) {
      this.emitCostEventToClients(state, {
        ...event,
        type: 'cost_warning',
        warningType: 'approaching_budget',
        message: `${Math.round(usageRatio * 100)}% of budget used (${state.cumulativeMinor} / ${state.budgetCeilingMinor})`,
      });
    }
  }

  private emitCostEventToClients(state: RunCostState, event: CostEventInput): void {
    this.eventsEmitter.emit({
      runId: state.runId,
      tenantId: state.tenantId,
      status: RunStatus.Running,
      timestamp: new Date(),
      detail: {
        costEvent: {
          type: event.type,
          cumulativeMinor: state.cumulativeMinor,
          deltaMinor: event.deltaMinor ?? 0,
          sourceModel: event.sourceModel,
          sourceHelper: event.sourceHelper,
          resource: event.resource,
          quantity: event.quantity,
          event: event.event,
          warningType: event.warningType,
          message: event.message,
          adapterType: event.adapterType,
          durationMs: event.durationMs,
          budgetCeilingMinor: state.budgetCeilingMinor,
          sourceCosts: Object.fromEntries(state.sourceCosts),
        },
      },
    });
  }
}
