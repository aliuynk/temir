'use client';

import useSWR from 'swr';
import { getConsoleHelper, getConsoleHelpers } from './data/helpers';
import type { ConsoleHelper } from './data/helpers';

const CONSOLE_HELPERS_KEY = 'console:helpers';

export function useConsoleHelpers() {
  return useSWR<ConsoleHelper[]>(
    CONSOLE_HELPERS_KEY,
    () => getConsoleHelpers(),
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    },
  );
}

export function useConsoleHelper(id?: string) {
  return useSWR<ConsoleHelper | undefined>(
    id ? [CONSOLE_HELPERS_KEY, id] : null,
    () => getConsoleHelper(id!),
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    },
  );
}
