/**
 * Billing Query Hooks
 *
 * React Query hooks for fetching balance, usage, and billing data.
 */

import { useAuth } from '@clerk/nextjs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelSubscription,
  getActiveSubscription,
  getTenantBalance,
  getUsageHistory,
  getUsageSummary,
  postV1PaymentsCheckout,
  type CreateCheckoutDto,
  type SubscriptionResponse,
  type TenantBalanceResponse,
  type UsageHistoryResponse,
  type UsageSummaryResponse,
} from '@temir/api-client';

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

  return useQuery<TenantBalanceResponse, Error>({
    queryKey: billingKeys.balance(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getTenantBalance(
        { tenantId },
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

  return useQuery<UsageHistoryResponse, Error>({
    queryKey: billingKeys.usageHistory(tenantId ?? '', params),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getUsageHistory(
        { tenantId, ...params },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      return data;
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

  return useQuery<UsageSummaryResponse, Error>({
    queryKey: billingKeys.usageSummary(tenantId ?? '', params),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getUsageSummary(
        { tenantId, ...params },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      return data;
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

  return useQuery<SubscriptionResponse | null, Error>({
    queryKey: billingKeys.subscription(tenantId ?? ''),
    queryFn: async () => {
      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getActiveSubscription({
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      return data;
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
    mutationFn: async (params: CreateCheckoutDto) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await postV1PaymentsCheckout(params, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      return data;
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

      const { data } = await cancelSubscription(
        subscriptionId,
        { cancelAtPeriodEnd, reason },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      return data;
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
