/**
 * Slack Integration Hooks
 *
 * TanStack Query hooks for Slack API operations.
 * Provides data fetching, caching, and mutations.
 */

import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@clerk/nextjs';
import {
  listSlackInstallations,
  getSlackInstallation,
  configureSlackHelper,
  updateSlackHelper,
  removeSlackHelper,
  disconnectSlackInstallation,
  type SlackInstallation,
  type SlackHelperConfig,
  type ConfigureSlackHelperRequest,
  type UpdateSlackHelperRequest,
  type GetInstallationResponse,
  type ListInstallationsResponse,
} from '@ac/api-client';

// =============================================================================
// Query Keys
// =============================================================================

export const slackKeys = {
  all: ['slack'] as const,
  installations: () => [...slackKeys.all, 'installations'] as const,
  installation: (id: string) => [...slackKeys.installations(), id] as const,
  helpers: (installationId: string) =>
    [...slackKeys.installation(installationId), 'helpers'] as const,
};

// =============================================================================
// Queries
// =============================================================================

/**
 * List all Slack installations for the current tenant.
 */
export function useSlackInstallations() {
  const { getToken } = useAuth();

  return useQuery<ListInstallationsResponse, Error>({
    queryKey: slackKeys.installations(),
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return listSlackInstallations(token);
    },
    staleTime: 30_000, // 30 seconds
  });
}

/**
 * Get details of a specific Slack installation.
 */
export function useSlackInstallation(installationId: string | null) {
  const { getToken } = useAuth();

  return useQuery<GetInstallationResponse, Error>({
    queryKey: slackKeys.installation(installationId!),
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return getSlackInstallation(installationId!, token);
    },
    enabled: !!installationId,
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

  return useMutation<
    SlackHelperConfig,
    Error,
    { installationId: string; request: ConfigureSlackHelperRequest }
  >({
    mutationFn: async ({ installationId, request }) => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return configureSlackHelper(installationId, request, token);
    },
    onSuccess: (_, { installationId }) => {
      // Invalidate installation details to refresh helper list
      queryClient.invalidateQueries({
        queryKey: slackKeys.installation(installationId),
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
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return updateSlackHelper(installationId, helperInstallId, request, token);
    },
    onSuccess: (_, { installationId }) => {
      queryClient.invalidateQueries({
        queryKey: slackKeys.installation(installationId),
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

  return useMutation<
    { success: boolean },
    Error,
    { installationId: string; helperInstallId: string }
  >({
    mutationFn: async ({ installationId, helperInstallId }) => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return removeSlackHelper(installationId, helperInstallId, token);
    },
    onSuccess: (_, { installationId }) => {
      queryClient.invalidateQueries({
        queryKey: slackKeys.installation(installationId),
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

  return useMutation<{ success: boolean }, Error, string>({
    mutationFn: async (installationId) => {
      const token = await getToken();
      if (!token) throw new Error('Not authenticated');
      return disconnectSlackInstallation(installationId, token);
    },
    onSuccess: () => {
      // Invalidate entire installations list
      queryClient.invalidateQueries({
        queryKey: slackKeys.installations(),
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


