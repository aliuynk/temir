'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Button,
  Card,
  CardContent,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@ac/ui';
import { useAuthStore } from '@/stores';
import { useAccountStatus, useInvalidateBuilder } from '@/features/console/hooks/use-builder';
import { ConnectOnboarding, EarningsDashboard } from '@/features/builder';
import { getBuilderOnboardingStatus } from '@ac/api-client';
import { Check, DollarSign, Wallet } from 'lucide-react';

// ============================================================================
// Success Banner
// ============================================================================

function OnboardingSuccessBanner({ onDismiss }: { onDismiss: () => void }) {
  return (
    <Card className="border-success/50 bg-success/5 mb-6">
      <CardContent className="flex items-center justify-between py-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-success/10 flex items-center justify-center">
            <Check className="h-5 w-5 text-success" />
          </div>
          <div>
            <p className="font-semibold text-success">Payout Account Set Up!</p>
            <p className="text-sm text-muted-foreground">
              You're ready to receive earnings from your helpers.
            </p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Page Component
// ============================================================================

export default function EarningsPage() {
  const { isSignedIn } = useAuth();
  const { currentTenant } = useAuthStore();
  const searchParams = useSearchParams();
  const { invalidateAccount, invalidateDashboard } = useInvalidateBuilder();

  const { data: account, isLoading: accountLoading } = useAccountStatus();

  const [showSuccess, setShowSuccess] = useState(false);
  const onboardingParam = searchParams.get('onboarding');

  useEffect(() => {
    if (onboardingParam === 'complete') {
      setShowSuccess(true);
      // Refresh account status
      invalidateAccount();
      invalidateDashboard();
      // Clean up URL
      window.history.replaceState({}, '', '/console/settings/earnings');
    }
  }, [onboardingParam, invalidateAccount, invalidateDashboard]);

  if (!isSignedIn || !currentTenant) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <DollarSign className="h-16 w-16 text-muted-foreground/50 mb-4" />
        <h2 className="text-2xl font-bold tracking-tight">Welcome to Agent Commons</h2>
        <p className="text-muted-foreground mt-2">
          Please sign in and select a workspace to view earnings.
        </p>
        <Button asChild className="mt-6">
          <Link href="/sign-in">Sign In</Link>
        </Button>
      </div>
    );
  }

  const status = account ? getBuilderOnboardingStatus(account) : 'not_started';
  const isSetupComplete = status === 'complete';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Earnings & Payouts"
        description="Manage your payout account and track earnings from your helpers."
      />

      {/* Success Banner */}
      {showSuccess && <OnboardingSuccessBanner onDismiss={() => setShowSuccess(false)} />}

      <Tabs defaultValue={isSetupComplete ? 'dashboard' : 'setup'} className="space-y-6">
        <TabsList>
          <TabsTrigger value="setup" className="flex items-center gap-2">
            <Wallet className="h-4 w-4" />
            Payout Setup
          </TabsTrigger>
          <TabsTrigger
            value="dashboard"
            disabled={!isSetupComplete && !accountLoading}
            className="flex items-center gap-2"
          >
            <DollarSign className="h-4 w-4" />
            Earnings
          </TabsTrigger>
        </TabsList>

        <TabsContent value="setup">
          <ConnectOnboarding />
        </TabsContent>

        <TabsContent value="dashboard">
          {isSetupComplete ? (
            <EarningsDashboard />
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                <Wallet className="h-16 w-16 text-muted-foreground/50 mb-4" />
                <h3 className="text-lg font-semibold">Set Up Your Payout Account</h3>
                <p className="text-muted-foreground mt-2 max-w-md">
                  Complete the payout setup to start tracking your earnings and receiving payouts.
                </p>
                <Button
                  className="mt-6"
                  onClick={() => {
                    const tabElement = document.querySelector('[value="setup"]') as HTMLElement;
                    tabElement?.click();
                  }}
                >
                  Get Started
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

