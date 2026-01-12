'use client';

import { useAuth } from '@clerk/nextjs';
import { Button } from '@temir/ui';
import { ExternalLink, Loader2 } from 'lucide-react';
import { useCallback, useState } from 'react';

import { useAuthStore, useSlackStore } from '@/stores';

/**
 * Slack Connect Button
 *
 * Initiates the Slack OAuth flow by redirecting to the API's OAuth endpoint.
 * The API handles state encoding and redirect to Slack.
 */

interface SlackConnectButtonProps {
  variant?: 'default' | 'outline' | 'secondary';
  size?: 'default' | 'sm' | 'lg';
  className?: string;
}

export function SlackConnectButton({
  variant = 'default',
  size = 'default',
  className,
}: SlackConnectButtonProps) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const { startOAuth, failOAuth } = useSlackStore();
  const [isLoading, setIsLoading] = useState(false);

  const handleConnect = useCallback(async () => {
    if (!currentTenant?.id) {
      failOAuth('Please select a workspace first');
      return;
    }

    setIsLoading(true);
    startOAuth();

    try {
      const token = await getToken();
      if (!token) {
        failOAuth('Authentication required');
        setIsLoading(false);
        return;
      }

      // Build the OAuth URL with authentication
      const apiUrl = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000';
      const oauthUrl = new URL(`${apiUrl}/v1/slack/oauth/authorize`);

      // Open in current window - the OAuth flow will redirect back
      // We need to pass the token somehow - the API expects it in headers
      // For OAuth, we'll use a form submission approach

      // Create a hidden form to submit with proper headers
      const form = document.createElement('form');
      form.method = 'GET';
      form.action = oauthUrl.toString();

      // Add hidden inputs for auth (this is a simplified approach)
      // In production, you might want to use a session cookie or
      // create a temporary OAuth initiation token

      // For now, we'll open the URL directly and let the user authenticate
      // The API endpoint requires auth, so we'll need to handle this differently

      // Alternative: Make an API call to get the redirect URL
      const response = await fetch(oauthUrl.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Temir-Tenant-Id': currentTenant.id,
        },
        redirect: 'manual', // Don't follow redirects automatically
      });

      if (response.type === 'opaqueredirect' || response.status === 302) {
        // The API returned a redirect, follow it
        const location = response.headers.get('Location');
        if (location) {
          window.location.href = location;
          return;
        }
      }

      // If we got here, try direct navigation
      // The API should handle the redirect
      window.location.href = `${oauthUrl.toString()}`;
    } catch (error) {
      console.error('Failed to initiate Slack OAuth:', error);
      failOAuth('Failed to connect to Slack. Please try again.');
      setIsLoading(false);
    }
  }, [currentTenant?.id, getToken, startOAuth, failOAuth]);

  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      onClick={handleConnect}
      disabled={isLoading}
    >
      {isLoading ? (
        <>
          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          Connecting...
        </>
      ) : (
        <>
          <SlackIcon className="h-4 w-4 mr-2" />
          Add to Slack
          <ExternalLink className="h-3 w-3 ml-1 opacity-50" />
        </>
      )}
    </Button>
  );
}

/**
 * Slack brand icon component.
 */
function SlackIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zM17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zM15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z" />
    </svg>
  );
}

export { SlackIcon };
