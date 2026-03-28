'use client';

import { useCallback, useRef, useState } from 'react';

interface CostStreamState {
  cumulativeMinor: number;
  budgetCeilingMinor: number;
  sourceCosts: Record<string, number>;
  sourceStatuses: Record<string, 'running' | 'completed' | 'failed'>;
  status: 'active' | 'paused' | 'completed' | 'exceeded';
  eventCount: number;
  warnings: Array<{ type: string; message: string; timestamp: string }>;
}

/**
 * Hook for consuming cost events from the live receipt stream.
 *
 * Parses cost events from the SSE run event stream and maintains
 * a reactive cost state that drives the CostTicker component.
 */
export function useCostStream(runId: string) {
  const [state, setState] = useState<CostStreamState>({
    cumulativeMinor: 0,
    budgetCeilingMinor: 0,
    sourceCosts: {},
    sourceStatuses: {},
    status: 'active',
    eventCount: 0,
    warnings: [],
  });

  const stateRef = useRef(state);
  stateRef.current = state;

  const processCostEvent = useCallback(
    (event: Record<string, unknown>) => {
      const costEvent = event.costEvent as Record<string, unknown> | undefined;
      if (!costEvent) return;

      const type = costEvent.type as string;
      const current = stateRef.current;

      const next: Partial<CostStreamState> = {
        eventCount: current.eventCount + 1,
      };

      if (type === 'cost_session_started') {
        next.budgetCeilingMinor =
          (costEvent.budgetCeilingMinor as number) ?? 0;
        next.status = 'active';
      }

      if (type === 'cost_tick') {
        const cumulative = costEvent.cumulativeMinor as number | undefined;
        if (cumulative != null) {
          next.cumulativeMinor = cumulative;
        }

        const sourceModel = costEvent.sourceModel as string | undefined;
        if (sourceModel) {
          const sourceCostsFromEvent = costEvent.sourceCosts as Record<string, number> | undefined;
          if (sourceCostsFromEvent) {
            next.sourceCosts = sourceCostsFromEvent;
          }

          next.sourceStatuses = {
            ...current.sourceStatuses,
            [sourceModel]: 'running' as const,
          };
        }
      }

      if (type === 'cost_milestone') {
        const milestoneEvent = costEvent.event as string | undefined;
        const sourceModel = costEvent.sourceModel as string | undefined;

        if (sourceModel) {
          if (milestoneEvent === 'invocation_completed') {
            next.sourceStatuses = {
              ...current.sourceStatuses,
              [sourceModel]: 'completed' as const,
            };
          } else if (milestoneEvent === 'invocation_failed') {
            next.sourceStatuses = {
              ...current.sourceStatuses,
              [sourceModel]: 'failed' as const,
            };
          } else if (milestoneEvent === 'invocation_started') {
            next.sourceStatuses = {
              ...current.sourceStatuses,
              [sourceModel]: 'running' as const,
            };
          }
        }

        const sourceCostsFromEvent = costEvent.sourceCosts as Record<string, number> | undefined;
        if (sourceCostsFromEvent) {
          next.sourceCosts = sourceCostsFromEvent;
          next.cumulativeMinor = Object.values(sourceCostsFromEvent).reduce(
            (sum, v) => sum + v,
            0,
          );
        }
      }

      if (type === 'cost_warning') {
        const warningMessage = costEvent.message as string ?? '';
        const warningType = costEvent.warningType as string ?? '';

        next.warnings = [
          ...current.warnings,
          {
            type: warningType,
            message: warningMessage,
            timestamp: new Date().toISOString(),
          },
        ];

        if (warningType === 'budget_exceeded') {
          next.status = 'exceeded';
        }
      }

      if (type === 'cost_session_completed') {
        next.status = 'completed';
        const totalCost = costEvent.cumulativeMinor as number | undefined;
        if (totalCost != null) {
          next.cumulativeMinor = totalCost;
        }
      }

      setState((prev) => ({ ...prev, ...next }));
    },
    [],
  );

  return {
    ...state,
    processCostEvent,
  };
}
