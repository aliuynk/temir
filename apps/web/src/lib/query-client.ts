/**
 * TanStack Query Client Configuration
 *
 * Centralized configuration for React Query with production-ready defaults.
 * This ensures consistent caching, refetching, and error handling across the app.
 */

import { QueryClient, type DefaultOptions } from '@tanstack/react-query';

/**
 * Default options for all queries.
 * These can be overridden per-query as needed.
 */
const defaultQueryOptions: DefaultOptions = {
  queries: {
    // Data stays fresh for 1 minute before refetch on window focus
    staleTime: 60 * 1000,

    // Garbage collection time - keep unused data for 5 minutes
    gcTime: 5 * 60 * 1000,

    // Don't refetch on window focus by default (can be enabled per query)
    refetchOnWindowFocus: false,

    // Retry failed requests once with exponential backoff
    retry: 1,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),

    // Don't refetch on mount if data is still fresh
    refetchOnMount: true,

    // Structural sharing for better performance
    structuralSharing: true,
  },
  mutations: {
    // Retry mutations once on failure
    retry: 1,
    retryDelay: 1000,
  },
};

/**
 * Create a new QueryClient instance.
 * Used for both client-side and server-side rendering.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: defaultQueryOptions,
  });
}

/**
 * Singleton query client for client-side usage.
 * This is created lazily to avoid issues with SSR.
 */
let browserQueryClient: QueryClient | undefined;

export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') {
    // Server: always create a new QueryClient
    return createQueryClient();
  }

  // Browser: use singleton pattern
  if (!browserQueryClient) {
    browserQueryClient = createQueryClient();
  }
  return browserQueryClient;
}

/**
 * Query key factories for consistent key management.
 * Following the query key factory pattern for type-safety and consistency.
 */
export const queryKeys = {
  // Runs
  runs: {
    all: ['runs'] as const,
    lists: () => [...queryKeys.runs.all, 'list'] as const,
    list: (params: Record<string, unknown>) => [...queryKeys.runs.lists(), params] as const,
    details: () => [...queryKeys.runs.all, 'detail'] as const,
    detail: (runId: string) => [...queryKeys.runs.details(), runId] as const,
    events: (runId: string) => [...queryKeys.runs.detail(runId), 'events'] as const,
    interaction: (runId: string) => [...queryKeys.runs.detail(runId), 'interaction'] as const,
    interactions: (runId: string) => [...queryKeys.runs.detail(runId), 'interactions'] as const,
  },

  interactions: {
    all: ['interactions'] as const,
    pending: (tenantId: string, limit?: number) =>
      [...queryKeys.interactions.all, 'pending', tenantId, limit] as const,
  },

  // Stats
  stats: {
    all: ['stats'] as const,
    dashboard: (tenantId: string) => [...queryKeys.stats.all, 'dashboard', tenantId] as const,
    tenant: (tenantId: string, params?: Record<string, unknown>) =>
      [...queryKeys.stats.all, 'tenant', tenantId, params] as const,
  },

  // Receipts
  receipts: {
    all: ['receipts'] as const,
    lists: () => [...queryKeys.receipts.all, 'list'] as const,
    list: (params: Record<string, unknown>) => [...queryKeys.receipts.lists(), params] as const,
    details: () => [...queryKeys.receipts.all, 'detail'] as const,
    detail: (receiptId: string) => [...queryKeys.receipts.details(), receiptId] as const,
  },

  // Helpers/Catalog
  helpers: {
    all: ['helpers'] as const,
    lists: () => [...queryKeys.helpers.all, 'list'] as const,
    list: (params?: Record<string, unknown>) => [...queryKeys.helpers.lists(), params] as const,
    details: () => [...queryKeys.helpers.all, 'detail'] as const,
    detail: (helperId: string) => [...queryKeys.helpers.details(), helperId] as const,
  },

  // Installs
  installs: {
    all: ['installs'] as const,
    lists: () => [...queryKeys.installs.all, 'list'] as const,
    list: (tenantId: string, params?: Record<string, unknown>) =>
      [...queryKeys.installs.lists(), tenantId, params] as const,
    detail: (installId: string) => [...queryKeys.installs.all, 'detail', installId] as const,
  },

  // Tenants
  tenants: {
    all: ['tenants'] as const,
    lists: () => [...queryKeys.tenants.all, 'list'] as const,
    detail: (tenantId: string) => [...queryKeys.tenants.all, 'detail', tenantId] as const,
    members: (tenantId: string) => [...queryKeys.tenants.detail(tenantId), 'members'] as const,
    invites: (tenantId: string) => [...queryKeys.tenants.detail(tenantId), 'invites'] as const,
  },
} as const;

/**
 * Type helper for query keys.
 */
export type QueryKeys = typeof queryKeys;
