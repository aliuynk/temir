'use client';

// Re-export all console hooks for convenience
export * from './hooks/use-runs';
export * from './hooks/use-stats';
export * from './hooks/use-installs';
export * from './hooks/use-receipts';
export * from './hooks/use-billing';
export * from './hooks/use-credits';
export * from './hooks/use-builder';

// Legacy exports (deprecated)
import useSWR from 'swr';

/**
 * @deprecated Use useInstalls from @/features/console/hooks/use-installs instead
 */
export function useConsoleHelpers() {
  return useSWR([], async () => [], {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
}

/**
 * @deprecated Use useRun from @/features/console/hooks/use-runs instead
 */
export function useConsoleHelper() {
  return useSWR(null, null);
}
