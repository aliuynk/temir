'use client';

import { Suspense, useEffect, useState } from 'react';

import { useAuth } from '@clerk/nextjs';
import { useRouter, useSearchParams } from 'next/navigation';

import {
  getOnboardingStatus,
  type OnboardingStatusResponse,
} from '@ac/api-client';
import { OnboardingFlow } from '@/features/onboarding/components/onboarding-flow';

function OnboardingContent() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<OnboardingStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Get invite token from URL if present
  const inviteToken = searchParams.get('token');

  useEffect(() => {
    async function checkOnboardingStatus() {
      if (!isLoaded) return;

      if (!isSignedIn) {
        // Preserve invite token in redirect
        const redirectUrl = inviteToken
          ? `/sign-in?redirect_url=${encodeURIComponent(`/onboarding?token=${inviteToken}`)}`
          : '/sign-in';
        router.push(redirectUrl);
        return;
      }

      try {
        const token = await getToken();
        if (!token) {
          router.push('/sign-in');
          return;
        }

        const { data: onboardingStatus } = await getOnboardingStatus({
          headers: { Authorization: `Bearer ${token}` },
        });
        setStatus(onboardingStatus);

        // If user has an invite token, don't auto-redirect (let them accept it)
        if (inviteToken) {
          setLoading(false);
          return;
        }

        // If user already has tenants and no pending invites, redirect to console
        if (
          onboardingStatus.hasAnyTenant &&
          onboardingStatus.pendingInvites.length === 0
        ) {
          router.push('/console');
          return;
        }
      } catch (err) {
        console.error('Failed to fetch onboarding status:', err);
        setError(err instanceof Error ? err.message : 'Failed to load onboarding status');
      } finally {
        setLoading(false);
      }
    }

    checkOnboardingStatus();
  }, [isLoaded, isSignedIn, getToken, router, inviteToken]);

  if (!isLoaded || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="text-destructive">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="text-primary underline"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return <OnboardingFlow initialStatus={status} inviteToken={inviteToken} />;
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            <p className="text-muted-foreground">Loading...</p>
          </div>
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}
