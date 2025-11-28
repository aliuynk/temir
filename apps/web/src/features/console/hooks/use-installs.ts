'use client';

import { useAuth } from '@clerk/nextjs';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  createInstall,
  deleteInstall,
  listInstalls,
  type Install,
  type RunSurface,
} from '@ac/api-client';

import { useAuthStore } from '@/stores';

interface UseInstallsResult {
  /** All installs for the current tenant */
  installs: Install[];
  /** Map of helperId -> installId for quick lookup */
  installMapping: Map<string, string>;
  /** Whether installs are loading */
  loading: boolean;
  /** Error message if fetch failed */
  error: string | null;
  /** Refresh installs from API */
  refresh: () => Promise<void>;
  /** Add a helper to the workspace */
  addHelper: (helperId: string, surface?: RunSurface) => Promise<Install>;
  /** Remove a helper from the workspace */
  removeHelper: (installId: string) => Promise<void>;
  /** Get install ID for a helper (null if not installed) */
  getInstallId: (helperId: string) => string | null;
}

/**
 * Hook to manage helper installs for the current tenant.
 *
 * Provides:
 * - List of all installs
 * - Helper -> Install ID mapping for run creation
 * - Add/remove helper functionality
 *
 * @example
 * ```tsx
 * function HelpersPage() {
 *   const { installs, installMapping, addHelper, loading } = useInstalls();
 *
 *   // Get helpers with their install IDs
 *   const helpers = await getConsoleHelpersWithInstalls(installMapping);
 *
 *   // Add a new helper
 *   const handleAdd = async (helperId: string) => {
 *     await addHelper(helperId);
 *   };
 * }
 * ```
 */
export function useInstalls(surface: RunSurface = 'console'): UseInstallsResult {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();

  const [installs, setInstalls] = useState<Install[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Build a stable mapping keyed by helperId for the requested surface.
  // Memoize to avoid recreating the Map on every render (prevents effect churn).
  const installMapping = useMemo(() => {
    const map = new Map<string, string>();
    for (const install of installs) {
      if (install.surface === surface) {
        map.set(install.helperId, install.installId);
      }
    }
    return map;
  }, [installs, surface]);

  const fetchInstalls = useCallback(async () => {
    if (!currentTenant) {
      setInstalls([]);
      setLoading(false);
      return;
    }

    try {
      const token = await getToken();
      if (!token) {
        setError('Not authenticated');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      const response = await listInstalls(currentTenant.id, token, { surface });
      setInstalls(response.installs);
    } catch (err) {
      console.error('Failed to fetch installs:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch installs');
    } finally {
      setLoading(false);
    }
  }, [currentTenant, getToken, surface]);

  // Fetch on mount and when tenant changes
  useEffect(() => {
    fetchInstalls();
  }, [fetchInstalls]);

  const addHelper = useCallback(
    async (helperId: string, installSurface: RunSurface = surface): Promise<Install> => {
      if (!currentTenant) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const install = await createInstall(
        currentTenant.id,
        {
          helperId,
          surface: installSurface,
        },
        token,
      );

      // Update local state
      setInstalls((prev) => [...prev, install]);

      return install;
    },
    [currentTenant, getToken, surface],
  );

  const removeHelper = useCallback(
    async (installId: string): Promise<void> => {
      if (!currentTenant) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      await deleteInstall(installId, currentTenant.id, token);

      // Update local state
      setInstalls((prev) => prev.filter((i) => i.installId !== installId));
    },
    [currentTenant, getToken],
  );

  const getInstallId = useCallback(
    (helperId: string): string | null => {
      return installMapping.get(helperId) ?? null;
    },
    [installMapping],
  );

  return {
    installs,
    installMapping,
    loading,
    error,
    refresh: fetchInstalls,
    addHelper,
    removeHelper,
    getInstallId,
  };
}

/**
 * Hook to get a single install ID for a helper.
 * Useful when you just need the install ID for running.
 */
export function useInstallId(helperId: string, surface: RunSurface = 'console'): {
  installId: string | null;
  loading: boolean;
  error: string | null;
} {
  const { installMapping, loading, error } = useInstalls(surface);

  return {
    installId: installMapping.get(helperId) ?? null,
    loading,
    error,
  };
}
