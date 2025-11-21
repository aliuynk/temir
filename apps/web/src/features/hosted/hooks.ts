'use client';

import useSWR from 'swr';
import { getHostedAppBySubdomain } from '@ac/api-client';
import type { HostedAppResponse } from '@ac/api-client';

const HOSTED_APP_KEY = 'hosted:app';

export function useHostedApp(subdomain?: string) {
  return useSWR<HostedAppResponse>(
    subdomain ? [HOSTED_APP_KEY, subdomain] : null,
    () => getHostedAppBySubdomain(subdomain!),
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    },
  );
}
