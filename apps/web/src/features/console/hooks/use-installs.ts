/**
 * Installs Query Hooks
 *
 * React Query hooks for managing helper installations and pricing.
 */

import { useAuth } from '@clerk/nextjs';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import {
  listInstalls,
  getInstall,
  createInstall,
  updateInstallPricing,
  resetInstallTrialUsage,
  deleteInstall,
  type Install,
  type InstallListResponse,
  type CreateInstallRequest,
  type UpdateInstallPricingRequest,
  type RunSurface,
} from '@ac/api-client';
import { useAuthStore } from '@/stores';

// ============================================================================
// Query Keys
// ============================================================================

export const installsKeys = {
  all: ['installs'] as const,
  lists: () => [...installsKeys.all, 'list'] as const,
  list: (tenantId: string, params?: { surface?: RunSurface; helperId?: string }) =>
    [...installsKeys.lists(), tenantId, params] as const,
  details: () => [...installsKeys.all, 'detail'] as const,
  detail: (installId: string) => [...installsKeys.details(), installId] as const,
};

// ============================================================================
// Types
// ============================================================================

export interface UseInstallsOptions {
  enabled?: boolean;
  refetchInterval?: number | false;
}

export interface UseInstallsParams {
  surface?: RunSurface;
  helperId?: string;
}

// ============================================================================
// List Hooks
// ============================================================================

/**
 * Fetch all installs for the current tenant.
 */
export function useInstalls(params: UseInstallsParams = {}, options: UseInstallsOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<InstallListResponse, Error>({
    queryKey: installsKeys.list(tenantId ?? '', params),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return listInstalls(tenantId, token, params);
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 60 * 1000, // 1 minute
    refetchInterval: options.refetchInterval,
  });
}

/**
 * Fetch a single install by ID.
 */
export function useInstall(installId: string | undefined, options: UseInstallsOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<Install, Error>({
    queryKey: installsKeys.detail(installId ?? ''),
    queryFn: async () => {
      if (!installId) {
        throw new Error('No install ID provided');
      }
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return getInstall(installId, tenantId, token);
    },
    enabled: !!installId && !!tenantId && options.enabled !== false,
    staleTime: 60 * 1000, // 1 minute
  });
}

// ============================================================================
// Mutation Hooks
// ============================================================================

/**
 * Create a new install.
 */
export function useCreateInstall() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: CreateInstallRequest) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return createInstall(tenantId, params, token);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: installsKeys.lists() });
    },
  });
}

/**
 * Update install pricing configuration.
 */
export function useUpdateInstallPricing() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      installId,
      ...pricingData
    }: UpdateInstallPricingRequest & { installId: string }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return updateInstallPricing(installId, tenantId, pricingData, token);
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: installsKeys.lists() });
      queryClient.invalidateQueries({ queryKey: installsKeys.detail(data.installId) });
    },
  });
}

/**
 * Reset trial usage for an install.
 */
export function useResetTrialUsage() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (installId: string) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return resetInstallTrialUsage(installId, tenantId, token);
    },
    onSuccess: (_, installId) => {
      queryClient.invalidateQueries({ queryKey: installsKeys.lists() });
      queryClient.invalidateQueries({ queryKey: installsKeys.detail(installId) });
    },
  });
}

/**
 * Delete an install.
 */
export function useDeleteInstall() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (installId: string) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      return deleteInstall(installId, tenantId, token);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: installsKeys.lists() });
    },
  });
}

// ============================================================================
// Invalidation
// ============================================================================

/**
 * Invalidate installs cache.
 */
export function useInvalidateInstalls() {
  const queryClient = useQueryClient();

  return {
    invalidateAll: () => {
      queryClient.invalidateQueries({ queryKey: installsKeys.all });
    },
    invalidateLists: () => {
      queryClient.invalidateQueries({ queryKey: installsKeys.lists() });
    },
    invalidateInstall: (installId: string) => {
      queryClient.invalidateQueries({ queryKey: installsKeys.detail(installId) });
    },
  };
}
