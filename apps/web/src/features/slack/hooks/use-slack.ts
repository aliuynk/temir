/**
 * Slack Integration Hooks
 *
 * TanStack Query hooks for Slack API operations.
 * Provides data fetching, caching, and mutations.
 */

import { useAuth } from '@clerk/nextjs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  listSlackInstallations,
  getSlackInstallation,
  configureSlackHelper,
  updateSlackHelper,
  removeSlackHelper,
  disconnectSlackInstallation,
  type SlackHelperConfig,
  type ConfigureSlackHelperRequest,
  type UpdateSlackHelperRequest,
  type GetInstallationResponse,
  type ListInstallationsResponse,
} from '@temir/api-client';
import { useCallback } from 'react';

import { useAuthStore } from '@/stores';

// =============================================================================
// Query Keys
// =============================================================================

export const slackKeys = {
  all: ['slack'] as const,
  installations: (tenantId: string) => [...slackKeys.all, 'installations', tenantId] as const,
  installation: (tenantId: string, id: string) =>
    [...slackKeys.installations(tenantId), id] as const,
  helpers: (tenantId: string, installationId: string) =>
    [...slackKeys.installation(tenantId, installationId), 'helpers'] as const,
};

// =============================================================================
// Queries
// =============================================================================

/**
 * List all Slack installations for the current tenant.
 */
export function useSlackInstallations() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<ListInstallationsResponse, Error>({
    queryKey: slackKeys.installations(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return listSlackInstallations(token, tenantId);
    },
    enabled: !!tenantId,
    staleTime: 30_000, // 30 seconds
  });
}

/**
 * Get details of a specific Slack installation.
 */
export function useSlackInstallation(installationId: string | null) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<GetInstallationResponse, Error>({
    queryKey: slackKeys.installation(tenantId ?? '', installationId ?? ''),
    queryFn: async () => {
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return getSlackInstallation(installationId!, token, tenantId);
    },
    enabled: !!installationId && !!tenantId,
    staleTime: 30_000,
  });
}

// =============================================================================
// Mutations
// =============================================================================

/**
 * Configure a helper for a Slack installation.
 */
export function useConfigureSlackHelper() {
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const { currentTenant } = useAuthStore();

  return useMutation<
    SlackHelperConfig,
    Error,
    { installationId: string; request: ConfigureSlackHelperRequest }
  >({
    mutationFn: async ({ installationId, request }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return configureSlackHelper(installationId, request, token, tenantId);
    },
    onSuccess: (_, { installationId }) => {
      if (!currentTenant?.id) return;
      // Invalidate installation details to refresh helper list
      queryClient.invalidateQueries({
        queryKey: slackKeys.installation(currentTenant.id, installationId),
      });
    },
  });
}

/**
 * Update a helper's Slack configuration.
 */
export function useUpdateSlackHelper() {
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const { currentTenant } = useAuthStore();

  return useMutation<
    SlackHelperConfig,
    Error,
    {
      installationId: string;
      helperInstallId: string;
      request: UpdateSlackHelperRequest;
    }
  >({
    mutationFn: async ({ installationId, helperInstallId, request }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return updateSlackHelper(installationId, helperInstallId, request, token, tenantId);
    },
    onSuccess: (_, { installationId }) => {
      if (!currentTenant?.id) return;
      queryClient.invalidateQueries({
        queryKey: slackKeys.installation(currentTenant.id, installationId),
      });
    },
  });
}

/**
 * Remove a helper from a Slack installation.
 */
export function useRemoveSlackHelper() {
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const { currentTenant } = useAuthStore();

  return useMutation<
    { success: boolean },
    Error,
    { installationId: string; helperInstallId: string }
  >({
    mutationFn: async ({ installationId, helperInstallId }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return removeSlackHelper(installationId, helperInstallId, token, tenantId);
    },
    onSuccess: (_, { installationId }) => {
      if (!currentTenant?.id) return;
      queryClient.invalidateQueries({
        queryKey: slackKeys.installation(currentTenant.id, installationId),
      });
    },
  });
}

/**
 * Disconnect a Slack installation.
 */
export function useDisconnectSlack() {
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const { currentTenant } = useAuthStore();

  return useMutation<{ success: boolean }, Error, string>({
    mutationFn: async (installationId) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) throw new Error('No tenant selected');
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return disconnectSlackInstallation(installationId, token, tenantId);
    },
    onSuccess: () => {
      if (!currentTenant?.id) return;
      // Invalidate entire installations list
      queryClient.invalidateQueries({
        queryKey: slackKeys.installations(currentTenant.id),
      });
    },
  });
}

// =============================================================================
// Utility Hooks
// =============================================================================

/**
 * Check if tenant has any active Slack installations.
 */
export function useHasSlackInstallation() {
  const { data, isLoading } = useSlackInstallations();

  return {
    hasInstallation: (data?.installations?.length ?? 0) > 0,
    isLoading,
  };
}

/**
 * Get the primary (first) Slack installation.
 */
export function usePrimarySlackInstallation() {
  const { data, isLoading, error } = useSlackInstallations();

  return {
    installation: data?.installations?.[0] ?? null,
    isLoading,
    error,
  };
}

/**
 * Invalidate all Slack queries.
 */
export function useInvalidateSlackQueries() {
  const queryClient = useQueryClient();

  return useCallback(() => {
    queryClient.invalidateQueries({ queryKey: slackKeys.all });
  }, [queryClient]);
}
