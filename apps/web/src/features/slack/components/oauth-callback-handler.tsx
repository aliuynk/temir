'use client';

import { toast } from '@temir/ui';
import { useSearchParams, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { useSlackStore, parseOAuthResult, shouldProcessOAuthResult } from '@/stores';

import { useInvalidateSlackQueries } from '../hooks/use-slack';

/**
 * OAuth Callback Handler
 *
 * Processes OAuth results from URL parameters after Slack redirects back.
 * Shows appropriate toast notifications and clears URL parameters.
 */

export function OAuthCallbackHandler() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { completeOAuth, failOAuth, resetOAuth } = useSlackStore();
  const invalidateSlackQueries = useInvalidateSlackQueries();
  const hasProcessed = useRef(false);

  useEffect(() => {
    // Only process once
    if (hasProcessed.current) return;

    // Check if there's an OAuth result to process
    if (!shouldProcessOAuthResult(searchParams)) return;

    hasProcessed.current = true;

    const result = parseOAuthResult(searchParams);

    if (result.success && result.teamName) {
      completeOAuth(result.teamName);
      toast.success(`Connected to ${result.teamName}`, {
        description: 'Your Slack workspace is now connected.',
      });
      invalidateSlackQueries();
    } else {
      failOAuth(result.error || 'Connection failed');
      toast.error('Slack connection failed', {
        description: result.error,
      });
    }

    // Clean up URL parameters
    const params = new URLSearchParams(searchParams.toString());
    params.delete('slack');
    params.delete('team');
    params.delete('message');

    const newUrl = params.toString()
      ? `${window.location.pathname}?${params.toString()}`
      : window.location.pathname;

    router.replace(newUrl, { scroll: false });

    // Reset OAuth state after a delay
    setTimeout(() => resetOAuth(), 5000);
  }, [searchParams, router, completeOAuth, failOAuth, resetOAuth, invalidateSlackQueries]);

  return null;
}
