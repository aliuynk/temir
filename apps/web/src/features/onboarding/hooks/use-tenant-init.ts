'use client';

import { useAuth } from '@clerk/nextjs';
import { getOnboardingStatus, listTenants, type OnboardingStatusResponse } from '@temir/api-client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { useTenant } from '@/hooks/use-tenant';
import { setTenantCookie } from '@/lib/tenant-cookie';
import { useAuthStore, type TenantInfo } from '@/stores';

interface UseTenantInitOptions {
  /** If true, redirect to onboarding if user has no tenants */
  requireTenant?: boolean;
  /** If true, skip initialization (useful for public pages) */
  skip?: boolean;
}

interface UseTenantInitResult {
  /** Whether initialization is in progress */
  loading: boolean;
  /** Error message if initialization failed */
  error: string | null;
  /** Whether the user has at least one tenant */
  hasTenant: boolean;
  /** Manually refresh tenant data */
  refresh: () => Promise<void>;
}

// Singleton to track if we've already fetched onboarding status
let onboardingStatusCache: {
  status: OnboardingStatusResponse | null;
  fetchedAt: number;
  userId: string | null;
} = {
  status: null,
  fetchedAt: 0,
  userId: null,
};

const CACHE_TTL_MS = 30000; // 30 seconds

/**
 * Hook to initialize tenant context on app load.
 *
 * This hook:
 * 1. Fetches the user's tenants from the API
 * 2. Populates the auth store with tenant data
 * 3. Optionally redirects to onboarding if no tenants exist
 *
 * @example
 * ```tsx
 * function ConsoleLayout({ children }) {
 *   const { loading, hasTenant } = useTenantInit({ requireTenant: true });
 *
 *   if (loading) return <LoadingSpinner />;
 *   if (!hasTenant) return null; // Will redirect to onboarding
 *
 *   return <>{children}</>;
 * }
 * ```
 */
export function useTenantInit(options: UseTenantInitOptions = {}): UseTenantInitResult {
  const { requireTenant = false, skip = false } = options;
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const router = useRouter();
  const tenantId = useTenant();
  const { tenants, setTenants, setCurrentTenant } = useAuthStore();

  const [loading, setLoading] = useState(!skip);
  const [error, setError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);

  const fetchTenants = useCallback(async () => {
    if (skip) return;
    if (!isLoaded || !isSignedIn) return;

    try {
      const token = await getToken();
      if (!token) {
        if (requireTenant) {
          router.push('/sign-in');
        }
        return;
      }

      setLoading(true);
      setError(null);

      const { data: tenantList } = await listTenants({
        headers: { Authorization: `Bearer ${token}` },
      });

      // Convert to TenantInfo format
      const tenantInfos: TenantInfo[] = tenantList.map((t) => ({
        id: t.tenantId,
        name: t.name,
        slug: t.tenantId,
        role: t.role,
      }));

      setTenants(tenantInfos);

      // Resolve Tenant Context
      if (tenantInfos.length > 0) {
        // 1. If we have a tenant context from cookie/subdomain, use it when valid.
        if (tenantId) {
          const matched = tenantInfos.find((t) => t.id === tenantId);
          if (matched) {
            setCurrentTenant(matched);
            setTenantCookie(matched.id);
            setInitialized(true);
          } else {
            // Stale/invalid tenant context: fall back to first tenant in user's list.
            // Non-null assertion safe: we're inside `if (tenantInfos.length > 0)`
            const target = tenantInfos[0]!;
            setCurrentTenant(target);
            setTenantCookie(target.id);
            setInitialized(true);
          }
        } else {
          // 2. No tenant context in URL/cookie.
          // If a tenant is required (console), select a default tenant in-app
          // instead of forcing host-based redirects.
          if (requireTenant) {
            // Non-null assertion safe: we're inside `if (tenantInfos.length > 0)`
            const target = tenantInfos[0]!;
            setCurrentTenant(target);
            setTenantCookie(target.id);
            setInitialized(true);
            return;
          }
          // If not required (e.g. /onboarding), do nothing.
          setInitialized(true);
        }
      } else {
        // No tenants found for user.
        if (requireTenant) {
          router.push('/onboarding');
          return;
        }
        setInitialized(true);
      }
    } catch (err) {
      console.error('Failed to initialize tenant context:', err);
      setError(err instanceof Error ? err.message : 'Failed to load workspace data');
    } finally {
      setLoading(false);
    }
  }, [
    isLoaded,
    isSignedIn,
    getToken,
    setTenants,
    setCurrentTenant,
    requireTenant,
    router,
    skip,
    tenantId,
  ]);

  useEffect(() => {
    // Only fetch if we haven't already and auth is ready
    if (!initialized && isLoaded && isSignedIn && !skip) {
      fetchTenants();
    } else if (!isSignedIn && isLoaded && !skip) {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, initialized, fetchTenants, skip]);

  return {
    loading,
    error,
    hasTenant: tenants.length > 0,
    refresh: fetchTenants,
  };
}

interface UseOnboardingCheckResult {
  /** Whether the check is in progress */
  loading: boolean;
  /** Whether user needs to complete onboarding (no tenants) */
  needsOnboarding: boolean;
  /** Whether user has pending invitations */
  hasPendingInvites: boolean;
  /** Full onboarding status (null if not loaded) */
  status: OnboardingStatusResponse | null;
  /** Force refresh the status */
  refresh: () => Promise<void>;
}

/**
 * Centralized hook to check if user needs onboarding.
 *
 * This is the single source of truth for onboarding state.
 * Use this instead of checking tenants.length === 0 directly.
 *
 * Features:
 * - Caches results to avoid redundant API calls
 * - Returns pending invites count
 * - Works across components
 *
 * @example
 * ```tsx
 * function AppShell({ children }) {
 *   const { loading, needsOnboarding } = useOnboardingCheck();
 *
 *   if (loading) return <Spinner />;
 *   if (needsOnboarding) {
 *     redirect('/onboarding');
 *   }
 *
 *   return <>{children}</>;
 * }
 * ```
 */
export function useOnboardingCheck(): UseOnboardingCheckResult {
  const { isLoaded, isSignedIn, getToken, userId } = useAuth();
  const { tenants, setTenants } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<OnboardingStatusResponse | null>(null);

  const fetchStatus = useCallback(async () => {
    if (!isLoaded || !isSignedIn) {
      setLoading(false);
      return;
    }

    // Check cache
    const now = Date.now();
    if (
      onboardingStatusCache.status &&
      onboardingStatusCache.userId === userId &&
      now - onboardingStatusCache.fetchedAt < CACHE_TTL_MS
    ) {
      setStatus(onboardingStatusCache.status);
      setLoading(false);
      return;
    }

    try {
      const token = await getToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const { data: onboardingStatus } = await getOnboardingStatus({
        headers: { Authorization: `Bearer ${token}` },
      });

      // Update cache
      onboardingStatusCache = {
        status: onboardingStatus,
        fetchedAt: now,
        userId: userId ?? null,
      };

      setStatus(onboardingStatus);

      // Also update tenant store if we have tenants
      if (onboardingStatus.tenants.length > 0) {
        const tenantInfos: TenantInfo[] = onboardingStatus.tenants.map((t) => ({
          id: t.tenantId,
          name: t.name,
          slug: t.tenantId,
          role: t.role,
        }));
        setTenants(tenantInfos);
      }
    } catch (err) {
      console.error('Failed to check onboarding status:', err);
      // On error, assume no onboarding needed to avoid blocking
      setStatus({
        hasAnyTenant: tenants.length > 0,
        tenants: [],
        pendingInvites: [],
      });
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, getToken, userId, tenants.length, setTenants]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  return {
    loading,
    needsOnboarding: status ? !status.hasAnyTenant : false,
    hasPendingInvites: status ? status.pendingInvites.length > 0 : false,
    status,
    refresh: fetchStatus,
  };
}

/**
 * Simple hook that just returns whether onboarding is needed.
 * Returns null while loading.
 *
 * @deprecated Use useOnboardingCheck for more control
 */
export function useNeedsOnboarding(): boolean | null {
  const { loading, needsOnboarding } = useOnboardingCheck();

  if (loading) return null;
  return needsOnboarding;
}
