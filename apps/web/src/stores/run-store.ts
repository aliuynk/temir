import { create } from 'zustand';

/**
 * Run Store
 * 
 * Manages active run state and SSE connections.
 * Provides real-time updates for run status across the application.
 */

export type RunStatus =
  | 'pending'
  | 'pending_payment'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'timed_out';

export interface RunEvent {
  id: string;
  runId: string;
  type: string;
  timestamp: string;
  detail?: Record<string, unknown>;
}

export interface ActiveRun {
  id: string;
  helperId: string;
  helperName: string;
  status: RunStatus;
  startedAt: string;
  events: RunEvent[];
  outputs?: Record<string, unknown>;
  error?: string;
}

interface RunState {
  // Active runs being tracked
  activeRuns: Map<string, ActiveRun>;
  
  // SSE connections
  sseConnections: Map<string, EventSource>;
  
  // Actions
  addRun: (run: ActiveRun) => void;
  updateRunStatus: (runId: string, status: RunStatus) => void;
  updateRunOutputs: (runId: string, outputs: Record<string, unknown>) => void;
  addRunEvent: (runId: string, event: RunEvent) => void;
  removeRun: (runId: string) => void;
  clearRuns: () => void;
  
  // SSE management
  connectToRun: (runId: string, tenantId: string, apiBaseUrl: string) => void;
  disconnectFromRun: (runId: string) => void;
  disconnectAll: () => void;
  
  // Selectors
  getRunById: (runId: string) => ActiveRun | undefined;
  getRunsByStatus: (status: RunStatus) => ActiveRun[];
  hasActiveRuns: () => boolean;
}

export const useRunStore = create<RunState>((set, get) => ({
  activeRuns: new Map(),
  sseConnections: new Map(),
  
  addRun: (run) => {
    set((state) => {
      const newRuns = new Map(state.activeRuns);
      newRuns.set(run.id, run);
      return { activeRuns: newRuns };
    });
  },
  
  updateRunStatus: (runId, status) => {
    set((state) => {
      const run = state.activeRuns.get(runId);
      if (!run) return state;
      
      const newRuns = new Map(state.activeRuns);
      newRuns.set(runId, { ...run, status });
      return { activeRuns: newRuns };
    });
  },
  
  updateRunOutputs: (runId, outputs) => {
    set((state) => {
      const run = state.activeRuns.get(runId);
      if (!run) return state;
      
      const newRuns = new Map(state.activeRuns);
      newRuns.set(runId, { ...run, outputs });
      return { activeRuns: newRuns };
    });
  },
  
  addRunEvent: (runId, event) => {
    set((state) => {
      const run = state.activeRuns.get(runId);
      if (!run) return state;
      
      const newRuns = new Map(state.activeRuns);
      newRuns.set(runId, {
        ...run,
        events: [...run.events, event],
      });
      return { activeRuns: newRuns };
    });
  },
  
  removeRun: (runId) => {
    // Disconnect SSE first
    get().disconnectFromRun(runId);
    
    set((state) => {
      const newRuns = new Map(state.activeRuns);
      newRuns.delete(runId);
      return { activeRuns: newRuns };
    });
  },
  
  clearRuns: () => {
    get().disconnectAll();
    set({ activeRuns: new Map() });
  },
  
  connectToRun: (runId, tenantId, apiBaseUrl) => {
    const { sseConnections, updateRunStatus, addRunEvent } = get();
    
    // Don't create duplicate connections
    if (sseConnections.has(runId)) return;
    
    const url = `${apiBaseUrl}/v1/runs/${runId}/events?tenantId=${tenantId}`;
    const eventSource = new EventSource(url);
    
    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        
        if (data.type === 'status') {
          updateRunStatus(runId, data.status);
        }
        
        if (data.type === 'complete') {
          updateRunStatus(runId, data.status);
          // Auto-disconnect on completion
          get().disconnectFromRun(runId);
        }
        
        // Add to events timeline
        addRunEvent(runId, {
          id: crypto.randomUUID(),
          runId,
          type: data.type,
          timestamp: new Date().toISOString(),
          detail: data,
        });
      } catch (error) {
        console.error('Failed to parse SSE event:', error);
      }
    };
    
    eventSource.onerror = () => {
      console.error(`SSE connection error for run ${runId}`);
      get().disconnectFromRun(runId);
    };
    
    set((state) => {
      const newConnections = new Map(state.sseConnections);
      newConnections.set(runId, eventSource);
      return { sseConnections: newConnections };
    });
  },
  
  disconnectFromRun: (runId) => {
    set((state) => {
      const eventSource = state.sseConnections.get(runId);
      if (eventSource) {
        eventSource.close();
      }
      
      const newConnections = new Map(state.sseConnections);
      newConnections.delete(runId);
      return { sseConnections: newConnections };
    });
  },
  
  disconnectAll: () => {
    const { sseConnections } = get();
    sseConnections.forEach((es) => es.close());
    set({ sseConnections: new Map() });
  },
  
  getRunById: (runId) => {
    return get().activeRuns.get(runId);
  },
  
  getRunsByStatus: (status) => {
    return Array.from(get().activeRuns.values()).filter(
      (run) => run.status === status
    );
  },
  
  hasActiveRuns: () => {
    const runs = get().activeRuns;
    return Array.from(runs.values()).some(
      (run) => run.status === 'running' || run.status === 'pending'
    );
  },
}));

// Hook for tracking a specific run
export function useActiveRun(runId: string | null): ActiveRun | undefined {
  return useRunStore((state) =>
    runId ? state.activeRuns.get(runId) : undefined
  );
}

// Hook for checking if there are any active runs
export function useHasActiveRuns(): boolean {
  return useRunStore((state) => state.hasActiveRuns());
}

