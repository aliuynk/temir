/**
 * Builder Query Hooks
 *
 * React Query hooks for builder/publisher operations:
 * - Stripe Connect account management
 * - Earnings tracking
 * - Transfer/payout history
 */

import { useAuth } from '@clerk/nextjs';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import {
  getAccountStatus,
  createConnectedAccount,
  getOnboardingLink,
  getDashboardLink,
  getEarnings,
  getBuilderDashboardStats,
  getTransfers,
  type ConnectedAccountStatus,
  type BuilderEarnings,
  type BuilderDashboardStats,
  type TransferListResponse,
  type CreateConnectedAccountParams,
  type OnboardingLinkParams,
  type ListTransfersParams,
} from '@ac/api-client';

// ============================================================================
// Query Keys
// ============================================================================

export const builderKeys = {
  all: ['builder'] as const,
  account: () => [...builderKeys.all, 'account'] as const,
  earnings: () => [...builderKeys.all, 'earnings'] as const,
  dashboard: () => [...builderKeys.all, 'dashboard'] as const,
  transfers: (params?: ListTransfersParams) =>
    [...builderKeys.all, 'transfers', params] as const,
};

// ============================================================================
// Types
// ============================================================================

export interface UseBuilderOptions {
  enabled?: boolean;
  refetchInterval?: number | false;
}

// ============================================================================
// Account Hooks
// ============================================================================

/**
 * Get the current user's connected account status.
 */
export function useAccountStatus(options: UseBuilderOptions = {}) {
  const { getToken } = useAuth();

  return useQuery<ConnectedAccountStatus, Error>({
    queryKey: builderKeys.account(),
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return getAccountStatus(token);
    },
    enabled: options.enabled !== false,
    staleTime: 30 * 1000, // 30 seconds
    refetchInterval: options.refetchInterval,
  });
}

/**
 * Create a connected account mutation.
 */
export function useCreateConnectedAccount() {
  const { getToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: CreateConnectedAccountParams) => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return createConnectedAccount(params, token);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: builderKeys.account() });
      queryClient.invalidateQueries({ queryKey: builderKeys.dashboard() });
    },
  });
}

/**
 * Get onboarding link mutation.
 */
export function useOnboardingLink() {
  const { getToken } = useAuth();

  return useMutation({
    mutationFn: async (params: OnboardingLinkParams) => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return getOnboardingLink(params, token);
    },
  });
}

/**
 * Get Stripe Dashboard link.
 */
export function useDashboardLink() {
  const { getToken } = useAuth();

  return useMutation({
    mutationFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return getDashboardLink(token);
    },
  });
}

// ============================================================================
// Earnings Hooks
// ============================================================================

/**
 * Get earnings summary for the current user.
 */
export function useEarnings(options: UseBuilderOptions = {}) {
  const { getToken } = useAuth();

  return useQuery<BuilderEarnings, Error>({
    queryKey: builderKeys.earnings(),
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return getEarnings(token);
    },
    enabled: options.enabled !== false,
    staleTime: 30 * 1000, // 30 seconds
    refetchInterval: options.refetchInterval,
  });
}

/**
 * Get comprehensive dashboard stats.
 */
export function useBuilderDashboard(options: UseBuilderOptions = {}) {
  const { getToken } = useAuth();

  return useQuery<BuilderDashboardStats, Error>({
    queryKey: builderKeys.dashboard(),
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return getBuilderDashboardStats(token);
    },
    enabled: options.enabled !== false,
    staleTime: 60 * 1000, // 1 minute
    refetchInterval: options.refetchInterval,
  });
}

// ============================================================================
// Transfers Hooks
// ============================================================================

/**
 * Get transfer history with pagination.
 */
export function useTransfers(
  params: ListTransfersParams = {},
  options: UseBuilderOptions = {},
) {
  const { getToken } = useAuth();

  return useQuery<TransferListResponse, Error>({
    queryKey: builderKeys.transfers(params),
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return getTransfers(params, token);
    },
    enabled: options.enabled !== false,
    staleTime: 60 * 1000, // 1 minute
  });
}

// ============================================================================
// Invalidation
// ============================================================================

/**
 * Invalidate builder cache.
 */
export function useInvalidateBuilder() {
  const queryClient = useQueryClient();

  return {
    invalidateAll: () => {
      queryClient.invalidateQueries({ queryKey: builderKeys.all });
    },
    invalidateAccount: () => {
      queryClient.invalidateQueries({ queryKey: builderKeys.account() });
    },
    invalidateEarnings: () => {
      queryClient.invalidateQueries({ queryKey: builderKeys.earnings() });
    },
    invalidateDashboard: () => {
      queryClient.invalidateQueries({ queryKey: builderKeys.dashboard() });
    },
  };
}

