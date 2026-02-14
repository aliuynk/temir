import { useAuth } from '@clerk/nextjs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getHostingBalance,
  getHostingUsage,
  getHostingPackages,
  createHostingCheckout,
  getHostingSpend,
  type CreateHostingCheckoutRequest,
} from '@temir/api-client';
import { toast } from '@temir/ui';

import { useAuthStore } from '@/stores';

// Query keys for caching and invalidation
export const hostingQueryKeys = {
  all: ['hosting'] as const,
  balance: (tenantId: string) => [...hostingQueryKeys.all, 'balance', tenantId] as const,
  usage: (tenantId: string) => [...hostingQueryKeys.all, 'usage', tenantId] as const,
  packages: (tenantId: string) => [...hostingQueryKeys.all, 'packages', tenantId] as const,
  spend: (tenantId: string, startDate?: string, endDate?: string) =>
    [...hostingQueryKeys.all, 'spend', tenantId, startDate, endDate] as const,
};

/**
 * Hook to get hosting credits balance.
 */
export function useHostingBalance() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery({
    queryKey: hostingQueryKeys.balance(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) throw new Error('No tenant selected');
      return getHostingBalance(tenantId, () => getToken());
    },
    enabled: !!tenantId,
    staleTime: 30_000, // 30 seconds
    refetchInterval: 60_000, // Refetch every minute
  });
}

/**
 * Hook to get hosting usage history.
 */
export function useHostingUsage(limit: number = 50) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery({
    queryKey: hostingQueryKeys.usage(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) throw new Error('No tenant selected');
      return getHostingUsage(tenantId, limit, () => getToken());
    },
    enabled: !!tenantId,
    staleTime: 60_000, // 1 minute
  });
}

/**
 * Hook to get available hosting credit packages.
 */
export function useHostingPackages() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery({
    queryKey: hostingQueryKeys.packages(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) throw new Error('No tenant selected');
      return getHostingPackages(() => getToken(), tenantId);
    },
    enabled: !!tenantId,
    staleTime: 300_000, // 5 minutes (packages don't change often)
  });
}

/**
 * Hook to get hosting spend summary.
 */
export function useHostingSpend(startDate?: Date, endDate?: Date) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery({
    queryKey: hostingQueryKeys.spend(
      tenantId ?? '',
      startDate?.toISOString(),
      endDate?.toISOString(),
    ),
    queryFn: async () => {
      if (!tenantId) throw new Error('No tenant selected');
      return getHostingSpend(tenantId, startDate, endDate, () => getToken());
    },
    enabled: !!tenantId,
    staleTime: 60_000, // 1 minute
  });
}

/**
 * Hook to create a hosting credits checkout session.
 */
export function useCreateHostingCheckout() {
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const { currentTenant } = useAuthStore();

  return useMutation({
    mutationFn: async (params: Omit<CreateHostingCheckoutRequest, 'tenantId'>) => {
      if (!currentTenant?.id) throw new Error('No tenant selected');
      return createHostingCheckout(
        {
          ...params,
          tenantId: currentTenant.id,
        },
        () => getToken(),
      );
    },
    onSuccess: (data) => {
      // Redirect to Stripe checkout
      if (data.url) {
        window.location.href = data.url;
      }
    },
    onError: (error) => {
      toast.error(`Failed to create checkout: ${(error as Error).message}`);
    },
  });
}

/**
 * Hook to invalidate hosting queries (e.g., after a successful payment).
 */
export function useInvalidateHostingQueries() {
  const queryClient = useQueryClient();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return () => {
    if (tenantId) {
      queryClient.invalidateQueries({ queryKey: hostingQueryKeys.balance(tenantId) });
      queryClient.invalidateQueries({ queryKey: hostingQueryKeys.usage(tenantId) });
    }
  };
}

/**
 * Hook to check if the current tenant has sufficient hosting credits.
 */
export function useHasHostingCredits(requiredMinor: number = 100) {
  const { data: balance, isLoading } = useHostingBalance();

  return {
    hasSufficientCredits: (balance?.availableMinor ?? 0) >= requiredMinor,
    availableMinor: balance?.availableMinor ?? 0,
    isLoading,
    enforcementEnabled: balance?.enforcementEnabled ?? false,
  };
}
