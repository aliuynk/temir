/**
 * Stats Query Hooks
 *
 * React Query hooks for fetching tenant analytics and dashboard stats.
 */

import { useAuth } from '@clerk/nextjs';
import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-client';
import { useAuthStore } from '@/stores';
import {
  getV1Stats,
  getV1StatsDashboard,
  type DashboardStatsDto,
  type TenantStatsDto,
} from '@ac/api-client';

// ============================================================================
// Types
// ============================================================================

export interface UseTenantStatsParams {
  startDate?: string;
  endDate?: string;
  [key: string]: unknown; // Index signature for query key compatibility
}

export interface UseStatsOptions {
  enabled?: boolean;
  refetchInterval?: number | false;
}

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch dashboard stats for the current tenant.
 * Optimized for the console overview page.
 *
 * @param options - Query options
 * @returns Query result with dashboard stats
 *
 * @example
 * ```tsx
 * const { data, isLoading } = useDashboardStats();
 * ```
 */
export function useDashboardStats(options: UseStatsOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<DashboardStatsDto, Error>({
    queryKey: queryKeys.stats.dashboard(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getV1StatsDashboard(
        { tenantId },
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      return data;
    },
    enabled: !!tenantId && options.enabled !== false,
    refetchInterval: options.refetchInterval,
    staleTime: 60 * 1000, // 1 minute for dashboard stats
  });
}

/**
 * Fetch detailed tenant stats with filtering.
 * Used for analytics pages and detailed reports.
 *
 * @param params - Date range filters
 * @param options - Query options
 * @returns Query result with detailed tenant stats
 *
 * @example
 * ```tsx
 * const { data } = useTenantStats({
 *   startDate: '2024-01-01',
 *   endDate: '2024-01-31',
 * });
 * ```
 */
export function useTenantStats(
  params: UseTenantStatsParams = {},
  options: UseStatsOptions = {},
) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<TenantStatsDto, Error>({
    queryKey: queryKeys.stats.tenant(tenantId ?? '', params),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getV1Stats(
        {
          tenantId,
          ...params,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      return data;
    },
    enabled: !!tenantId && options.enabled !== false,
    refetchInterval: options.refetchInterval,
    staleTime: 60 * 1000, // 1 minute for detailed stats
  });
}

