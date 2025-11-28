'use client';

import useSWR from 'swr';
// Deprecated hooks (legacy). Kept for backward compatibility; return empty data.
export function useConsoleHelpers() {
  return useSWR([], async () => [], {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
}

export function useConsoleHelper() {
  return useSWR(null, null);
}
