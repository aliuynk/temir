/**
 * Billing Query Hooks
 *
 * React Query hooks for fetching balance, usage, and billing data.
 */

import { useAuth } from '@clerk/nextjs';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import {
  getTenantBalance,
  getUsageHistory,
  getUsageSummary,
  getActiveSubscription,
  createCheckout,
  cancelSubscription,
  type TenantBalance,
  type UsageHistory,
  type UsageSummary,
  type UsageHistoryParams,
  type UsageSummaryParams,
  type Subscription,
  type CreateCheckoutParams,
} from '@ac/api-client';
import { useAuthStore } from '@/stores';

// ============================================================================
// Query Keys
// ============================================================================

const billingKeys = {
  all: ['billing'] as const,
  balance: (tenantId: string) => [...billingKeys.all, 'balance', tenantId] as const,
  usageHistory: (tenantId: string, params?: Record<string, unknown>) =>
    [...billingKeys.all, 'usage-history', tenantId, params] as const,
  usageSummary: (tenantId: string, params?: Record<string, unknown>) =>
    [...billingKeys.all, 'usage-summary', tenantId, params] as const,
  subscription: (tenantId: string) => [...billingKeys.all, 'subscription', tenantId] as const,
};

// ============================================================================
// Types
// ============================================================================

export interface UseUsageHistoryParams {
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
  [key: string]: unknown; // Index signature for query key compatibility
}

export interface UseUsageSummaryParams {
  startDate?: string;
  endDate?: string;
  [key: string]: unknown; // Index signature for query key compatibility
}

export interface UseBillingOptions {
  enabled?: boolean;
  refetchInterval?: number | false;
}

// ============================================================================
// Balance Hook
// ============================================================================

/**
 * Fetch the current balance for the tenant.
 */
export function useTenantBalance(options: UseBillingOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<TenantBalance, Error>({
    queryKey: billingKeys.balance(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return getTenantBalance(tenantId, token);
    },
    enabled: !!tenantId && options.enabled !== false,
    refetchInterval: options.refetchInterval,
    staleTime: 30 * 1000, // 30 seconds for balance
  });
}

// ============================================================================
// Usage Hooks
// ============================================================================

/**
 * Fetch usage history (ledger entries) for the tenant.
 */
export function useUsageHistory(
  params: UseUsageHistoryParams = {},
  options: UseBillingOptions = {},
) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<UsageHistory, Error>({
    queryKey: billingKeys.usageHistory(tenantId ?? '', params),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return getUsageHistory({ tenantId, ...params }, token);
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 60 * 1000, // 1 minute
  });
}

/**
 * Fetch usage summary with daily and per-helper breakdown.
 */
export function useUsageSummary(
  params: UseUsageSummaryParams = {},
  options: UseBillingOptions = {},
) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<UsageSummary, Error>({
    queryKey: billingKeys.usageSummary(tenantId ?? '', params),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return getUsageSummary({ tenantId, ...params }, token);
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 60 * 1000, // 1 minute
  });
}

// ============================================================================
// Subscription Hooks
// ============================================================================

/**
 * Fetch the active subscription for the tenant.
 */
export function useSubscription(options: UseBillingOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<Subscription | null, Error>({
    queryKey: billingKeys.subscription(tenantId ?? ''),
    queryFn: async () => {
      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return getActiveSubscription(token);
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

/**
 * Create a checkout session mutation.
 */
export function useCreateCheckout() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: Omit<CreateCheckoutParams, 'tenantId'>) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return createCheckout({ ...params, tenantId }, token);
    },
    onSuccess: () => {
      // Invalidate balance after checkout (will be updated by webhook)
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: billingKeys.balance(tenantId) });
      }
    },
  });
}

/**
 * Cancel subscription mutation.
 */
export function useCancelSubscription() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      subscriptionId,
      cancelAtPeriodEnd,
      reason,
    }: {
      subscriptionId: string;
      cancelAtPeriodEnd: boolean;
      reason: string;
    }) => {
      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return cancelSubscription(subscriptionId, cancelAtPeriodEnd, reason, token);
    },
    onSuccess: () => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: billingKeys.subscription(tenantId) });
      }
    },
  });
}

// ============================================================================
// Invalidation
// ============================================================================

/**
 * Invalidate billing cache.
 */
export function useInvalidateBilling() {
  const queryClient = useQueryClient();
  const { currentTenant } = useAuthStore();

  return {
    invalidateAll: () => {
      queryClient.invalidateQueries({ queryKey: billingKeys.all });
    },
    invalidateBalance: () => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: billingKeys.balance(tenantId) });
      }
    },
    invalidateUsage: () => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: billingKeys.usageHistory(tenantId) });
        queryClient.invalidateQueries({ queryKey: billingKeys.usageSummary(tenantId) });
      }
    },
  };
}

