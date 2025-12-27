'use client';

import type { HostedApp } from '@temir/api-client';
import { getHostedApp } from '@temir/api-client';
import useSWR from 'swr';

const HOSTED_APP_KEY = 'hosted:app';

export function useHostedApp(subdomain?: string) {
  return useSWR<HostedApp>(
    subdomain ? [HOSTED_APP_KEY, subdomain] : null,
    () => getHostedApp(subdomain!).then((r) => r.data),
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    },
  );
}
