import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@clerk/nextjs';
import { useCallback } from 'react';
import {
  listHelpers,
  getHelper,
  createHelper,
  updateHelper,
  deleteHelper,
  createVersion,
  listVersions,
  publishVersion,
  validateManifest,
  type HelperSummary,
  type HelperDetail,
  type HelperVersionSummary,
  type CreateHelperRequest,
  type UpdateHelperRequest,
  type CreateVersionRequest,
  type ManifestValidationResult,
  type HelperManifest,
} from '@ac/api-client';

import { useAuthStore } from '@/stores';

/**
 * Query key factory for builder-related queries.
 */
export const builderKeys = {
  all: ['builder'] as const,
  helpers: () => [...builderKeys.all, 'helpers'] as const,
  helperList: (tenantId: string) => [...builderKeys.helpers(), 'list', tenantId] as const,
  helperDetail: (helperId: string, tenantId: string) =>
    [...builderKeys.helpers(), 'detail', helperId, tenantId] as const,
  versions: (helperId: string, tenantId: string) =>
    [...builderKeys.helpers(), 'versions', helperId, tenantId] as const,
};

// ============================================================================
// List Helpers
// ============================================================================

export interface UseHelpersOptions {
  enabled?: boolean;
}

export function useHelpers(options: UseHelpersOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<HelperSummary[], Error>({
    queryKey: builderKeys.helperList(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return listHelpers(tenantId, token);
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 30 * 1000,
  });
}

// ============================================================================
// Get Helper Detail
// ============================================================================

export interface UseHelperOptions {
  enabled?: boolean;
}

export function useHelper(helperId: string | undefined, options: UseHelperOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<HelperDetail, Error>({
    queryKey: builderKeys.helperDetail(helperId ?? '', tenantId ?? ''),
    queryFn: async () => {
      if (!helperId || !tenantId) throw new Error('Missing helperId or tenantId');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return getHelper(helperId, tenantId, token);
    },
    enabled: !!helperId && !!tenantId && options.enabled !== false,
    staleTime: 30 * 1000,
  });
}

// ============================================================================
// List Versions
// ============================================================================

export function useHelperVersions(helperId: string | undefined) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<HelperVersionSummary[], Error>({
    queryKey: builderKeys.versions(helperId ?? '', tenantId ?? ''),
    queryFn: async () => {
      if (!helperId || !tenantId) throw new Error('Missing helperId or tenantId');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return listVersions(helperId, tenantId, token);
    },
    enabled: !!helperId && !!tenantId,
    staleTime: 30 * 1000,
  });
}

// ============================================================================
// Mutations
// ============================================================================

export function useCreateHelper() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (request: Omit<CreateHelperRequest, 'tenantId'>) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      
      return createHelper({ ...request, tenantId }, token);
    },
    onSuccess: () => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: builderKeys.helperList(tenantId) });
      }
    },
  });
}

export function useUpdateHelper() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      helperId,
      request,
    }: {
      helperId: string;
      request: UpdateHelperRequest;
    }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      
      return updateHelper(helperId, tenantId, request, token);
    },
    onSuccess: (_, { helperId }) => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: builderKeys.helperDetail(helperId, tenantId) });
        queryClient.invalidateQueries({ queryKey: builderKeys.helperList(tenantId) });
      }
    },
  });
}

export function useDeleteHelper() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (helperId: string) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      
      return deleteHelper(helperId, tenantId, token);
    },
    onSuccess: () => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: builderKeys.helperList(tenantId) });
      }
    },
  });
}

export function useCreateVersion() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      helperId,
      request,
    }: {
      helperId: string;
      request: CreateVersionRequest;
    }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      
      return createVersion(helperId, tenantId, request, token);
    },
    onSuccess: (_, { helperId }) => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: builderKeys.helperDetail(helperId, tenantId) });
        queryClient.invalidateQueries({ queryKey: builderKeys.versions(helperId, tenantId) });
        queryClient.invalidateQueries({ queryKey: builderKeys.helperList(tenantId) });
      }
    },
  });
}

export function usePublishVersion() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      helperId,
      version,
    }: {
      helperId: string;
      version: string;
    }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      
      return publishVersion(helperId, version, tenantId, token);
    },
    onSuccess: (_, { helperId }) => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: builderKeys.helperDetail(helperId, tenantId) });
        queryClient.invalidateQueries({ queryKey: builderKeys.versions(helperId, tenantId) });
      }
    },
  });
}

// ============================================================================
// Validation Hook
// ============================================================================

export function useValidateManifest() {
  const { getToken } = useAuth();

  return useMutation<ManifestValidationResult, Error, Record<string, unknown>>({
    mutationFn: async (manifest) => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return validateManifest(manifest, token);
    },
  });
}

// ============================================================================
// Cache Invalidation Utilities
// ============================================================================

export function useInvalidateBuilderQueries() {
  const queryClient = useQueryClient();
  const { currentTenant } = useAuthStore();

  return {
    invalidateHelperList: useCallback(() => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: builderKeys.helperList(tenantId) });
      }
    }, [queryClient, currentTenant]),

    invalidateHelper: useCallback(
      (helperId: string) => {
        const tenantId = currentTenant?.id;
        if (tenantId) {
          queryClient.invalidateQueries({
            queryKey: builderKeys.helperDetail(helperId, tenantId),
          });
        }
      },
      [queryClient, currentTenant]
    ),

    invalidateAll: useCallback(() => {
      queryClient.invalidateQueries({ queryKey: builderKeys.all });
    }, [queryClient]),
  };
}


