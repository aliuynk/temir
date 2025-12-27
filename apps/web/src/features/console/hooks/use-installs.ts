/**
 * Installs Query Hooks
 *
 * React Query hooks for managing helper installations and pricing.
 */

import { useAuth } from '@clerk/nextjs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createInstall,
  deleteInstall,
  getInstall,
  listInstalls,
  resetTrialUsage,
  updateInstallPricing,
  type CreateInstallDto,
  type InstallListResponse,
  type InstallResponse,
  type InstallPricingResponse,
  type ListInstallsParams,
  type UpdateInstallPricingDto,
} from '@temir/api-client';

import { useAuthStore } from '@/stores';

// ============================================================================
// Query Keys
// ============================================================================

export const installsKeys = {
  all: ['installs'] as const,
  lists: () => [...installsKeys.all, 'list'] as const,
  list: (tenantId: string, params?: Omit<ListInstallsParams, 'tenantId'>) =>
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
  surface?: string;
  helperId?: string;
}

// Backwards-compatible aliases for UI code that previously depended on the
// now-removed manual `Install` / `InstallPricing` types from @temir/api-client.
// These map directly onto the generated API models.
export type Install = InstallResponse;
export type InstallPricing = InstallPricingResponse;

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

      const { data } = await listInstalls(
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

  return useQuery<InstallResponse, Error>({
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

      const { data } = await getInstall(
        installId,
        { tenantId },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      return data;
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
    mutationFn: async (params: CreateInstallDto) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await createInstall(
        params,
        { tenantId },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      return data;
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
    }: UpdateInstallPricingDto & { installId: string }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await updateInstallPricing(
        installId,
        pricingData,
        { tenantId },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      return data;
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

      const { data } = await resetTrialUsage(
        installId,
        { tenantId },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      return data;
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

      const { data } = await deleteInstall(
        installId,
        { tenantId },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      return data;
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
