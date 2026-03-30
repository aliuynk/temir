/**
 * Runs Query Hooks
 *
 * React Query hooks for fetching and managing run data.
 * Provides type-safe, cached access to runs with automatic refetching.
 */

import { useAuth } from '@clerk/nextjs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelRun,
  getActiveInteraction,
  getRun,
  listRuns,
  listRunInteractions,
  postV1PaymentsRefunds,
  respondToInteraction,
  type ActiveRunInteraction,
  type ListRunsParams,
  type ListRunsResponse,
  type RunResponse,
  type RunInteractionSummary,
  type RunStatus,
} from '@temir/api-client';

import { queryKeys } from '@/lib/query-client';
import { useAuthStore } from '@/stores';

// ============================================================================
// Types
// ============================================================================

export interface UseRunsParams {
  helperId?: string;
  installId?: string;
  status?: RunStatus;
  surface?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
  sortBy?: 'createdAt' | 'updatedAt' | 'status';
  sortOrder?: 'asc' | 'desc';
}

export interface UseRunsOptions {
  enabled?: boolean;
  refetchInterval?: number | false;
}

type ExtendedRunStatus = RunStatus | 'awaiting_interaction' | 'awaiting_sub_agent';

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch a paginated list of runs for the current tenant.
 *
 * @param params - Filtering and pagination parameters
 * @param options - Query options (enabled, refetchInterval)
 * @returns Query result with runs data, pagination info, and loading state
 *
 * @example
 * ```tsx
 * const { data, isLoading } = useRuns({ status: 'succeeded', limit: 20 });
 * ```
 */
export function useRuns(params: UseRunsParams = {}, options: UseRunsOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  const queryParams: ListRunsParams | null = tenantId
    ? {
        tenantId,
        ...params,
      }
    : null;

  return useQuery<ListRunsResponse, Error>({
    queryKey: queryKeys.runs.list(queryParams ?? {}),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await listRuns(
        {
          tenantId,
          ...params,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      return data;
    },
    enabled: !!tenantId && options.enabled !== false,
    refetchInterval: options.refetchInterval,
    staleTime: 30 * 1000, // 30 seconds for runs list
  });
}

/**
 * Fetch a single run by ID.
 *
 * @param runId - The run ID to fetch
 * @param options - Query options
 * @returns Query result with run detail data
 *
 * @example
 * ```tsx
 * const { data: run, isLoading } = useRun('run_abc123');
 * ```
 */
export function useRun(runId: string | undefined, options: UseRunsOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<RunResponse, Error>({
    queryKey: queryKeys.runs.detail(runId ?? ''),
    queryFn: async () => {
      if (!runId) {
        throw new Error('No run ID provided');
      }
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getRun(
        runId,
        {
          tenantId,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      return data;
    },
    enabled: !!runId && !!tenantId && options.enabled !== false,
    refetchInterval: options.refetchInterval,
    staleTime: 10 * 1000, // 10 seconds for active run
  });
}

/**
 * Hook for active runs with automatic refetching.
 * Useful for monitoring running jobs.
 *
 * @param runId - The run ID to watch
 * @returns Query result with automatic updates while run is active
 */
export function useActiveRun(runId: string | undefined) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<RunResponse, Error>({
    queryKey: queryKeys.runs.detail(runId ?? ''),
    queryFn: async () => {
      if (!runId) {
        throw new Error('No run ID provided');
      }
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getRun(
        runId,
        {
          tenantId,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      return data;
    },
    enabled: !!runId && !!tenantId,
    // Refetch every 2 seconds while the run is active
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;

      const currentStatus = data.status as ExtendedRunStatus | undefined;
      const isActive =
        currentStatus === 'pending' ||
        currentStatus === 'running' ||
        currentStatus === 'awaiting_interaction' ||
        currentStatus === 'awaiting_sub_agent';
      return isActive ? 2000 : false;
    },
  });
}

export function useActiveInteraction(
  runId: string | undefined,
  options: UseRunsOptions = {},
) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<ActiveRunInteraction | null, Error>({
    queryKey: queryKeys.runs.interaction(runId ?? ''),
    queryFn: async () => {
      if (!runId) {
        throw new Error('No run ID provided');
      }
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getActiveInteraction(runId, tenantId, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      return data;
    },
    enabled: !!runId && !!tenantId && options.enabled !== false,
    refetchInterval: options.refetchInterval ?? 2000,
    staleTime: 0,
  });
}

export function useRunInteractions(
  runId: string | undefined,
  options: UseRunsOptions = {},
) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<RunInteractionSummary[], Error>({
    queryKey: queryKeys.runs.interactions(runId ?? ''),
    queryFn: async () => {
      if (!runId) {
        throw new Error('No run ID provided');
      }
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await listRunInteractions(runId, tenantId, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      return data.interactions;
    },
    enabled: !!runId && !!tenantId && options.enabled !== false,
    refetchInterval: options.refetchInterval,
    staleTime: 5 * 1000,
  });
}

/**
 * Prefetch runs data for faster navigation.
 * Call this before navigating to the runs page.
 */
export function usePrefetchRuns() {
  const queryClient = useQueryClient();
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();

  return async (params: UseRunsParams = {}) => {
    const tenantId = currentTenant?.id;
    if (!tenantId) return;

    const token = await getToken();
    if (!token) return;

    const queryParams: ListRunsParams = {
      tenantId,
      ...params,
    };

    await queryClient.prefetchQuery({
      queryKey: queryKeys.runs.list(queryParams),
      queryFn: async () => {
        const { data } = await listRuns(queryParams, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        return data;
      },
      staleTime: 30 * 1000,
    });
  };
}

/**
 * Invalidate runs cache.
 * Call this after creating a new run or when runs data needs refresh.
 */
export function useInvalidateRuns() {
  const queryClient = useQueryClient();

  return {
    invalidateAll: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.all });
    },
    invalidateLists: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.lists() });
    },
    invalidateRun: (runId: string) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.detail(runId) });
    },
  };
}

// ============================================================================
// Mutation Hooks
// ============================================================================

export function useCancelRun() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: { runId: string; reason?: string }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await cancelRun(
        params.runId,
        { tenantId },
        params.reason ? { reason: params.reason } : undefined,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      return data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.detail(variables.runId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.lists() });
    },
  });
}

export function useRefundRun() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: { runId: string; reason?: string }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await postV1PaymentsRefunds(
        {
          runId: params.runId,
          reason: params.reason,
        },
        { tenantId },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      return data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.detail(variables.runId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.lists() });
      queryClient.invalidateQueries({ queryKey: ['billing'] });
    },
  });
}

export function useRespondToInteraction() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: {
      runId: string;
      interactionId: string;
      action: 'respond' | 'skip' | 'abort';
      data?: Record<string, unknown>;
      message?: string;
    }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await respondToInteraction(
        params.runId,
        params.interactionId,
        tenantId,
        {
          action: params.action,
          data: params.data,
          message: params.message,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      return data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.detail(variables.runId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.interaction(variables.runId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.interactions(variables.runId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.runs.lists() });
    },
  });
}
