/**
 * Credits Query Hooks
 *
 * React Query hooks for credits balance and top-up operations.
 */

import { useAuth } from '@clerk/nextjs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCreditsCheckout,
  getCreditPackages,
  getCreditsBalance,
  type CreateCreditsCheckoutDto,
  type CreditPackagesResponse,
  type CreditsBalanceResponse,
} from '@temir/api-client';

import { useAuthStore } from '@/stores';

// ============================================================================
// Query Keys
// ============================================================================

export const creditsKeys = {
  all: ['credits'] as const,
  balance: (tenantId: string) => [...creditsKeys.all, 'balance', tenantId] as const,
  packages: (tenantId: string) => [...creditsKeys.all, 'packages', tenantId] as const,
};

// ============================================================================
// Types
// ============================================================================

export interface UseCreditsOptions {
  enabled?: boolean;
  refetchInterval?: number | false;
}

// ============================================================================
// Balance Hook
// ============================================================================

/**
 * Fetch current credit balance for the tenant.
 * Includes estimated runs and average cost.
 */
export function useCreditsBalance(options: UseCreditsOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<CreditsBalanceResponse, Error>({
    queryKey: creditsKeys.balance(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getCreditsBalance(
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
    refetchInterval: options.refetchInterval ?? 30000, // Default: 30s
    staleTime: 10000, // 10 seconds
  });
}

// ============================================================================
// Packages Hook
// ============================================================================

/**
 * Fetch available credit packages.
 */
export function useCreditPackages(options: UseCreditsOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<CreditPackagesResponse, Error>({
    queryKey: creditsKeys.packages(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getCreditPackages({
        headers: {
          Authorization: `Bearer ${token}`,
          'x-temir-tenant-id': tenantId,
        },
      });
      return data;
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 5 * 60 * 1000, // 5 minutes - packages don't change often
  });
}

// ============================================================================
// Checkout Mutation
// ============================================================================

/**
 * Create a checkout session for purchasing credits.
 * Returns the Stripe Checkout URL for redirect.
 */
export function useCreditsCheckout() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: CreateCreditsCheckoutDto) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await createCreditsCheckout(params, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      return data;
    },
    onSuccess: () => {
      // Invalidate balance after checkout completes
      // (Stripe webhook will actually update the balance)
      const tenantId = currentTenant?.id;
      if (tenantId) {
        // Wait a bit for webhook to process
        setTimeout(() => {
          queryClient.invalidateQueries({
            queryKey: creditsKeys.balance(tenantId),
          });
        }, 2000);
      }
    },
  });
}

// ============================================================================
// Invalidation
// ============================================================================

/**
 * Invalidate credits cache.
 */
export function useInvalidateCredits() {
  const queryClient = useQueryClient();
  const { currentTenant } = useAuthStore();

  return {
    invalidateAll: () => {
      queryClient.invalidateQueries({ queryKey: creditsKeys.all });
    },
    invalidateBalance: () => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({
          queryKey: creditsKeys.balance(tenantId),
        });
      }
    },
  };
}
