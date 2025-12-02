'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@clerk/nextjs';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Progress,
  Separator,
} from '@ac/ui';
import { useAuthStore } from '@/stores';
import {
  useUsageHistory,
  useUsageSummary,
  useSubscription,
  useCreateCheckout,
  useCancelSubscription,
} from '@/features/console/hooks/use-billing';
import { useInvalidateCredits } from '@/features/console/hooks/use-credits';
import { BalanceWidget, CreditsTopUpDialog } from '@/features/billing';
import {
  ArrowUpRight,
  CreditCard,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Activity,
  Calendar,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ExternalLink,
  Check,
} from 'lucide-react';

// ============================================================================
// Success Banner Component
// ============================================================================

function SuccessBanner({ onDismiss }: { onDismiss: () => void }) {
  return (
    <Card className="border-success/50 bg-success/5 mb-6">
      <CardContent className="flex items-center justify-between py-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-success/10 flex items-center justify-center">
            <Check className="h-5 w-5 text-success" />
          </div>
          <div>
            <p className="font-semibold text-success">Credits Added Successfully!</p>
            <p className="text-sm text-muted-foreground">
              Your balance has been updated. You can now run helpers.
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
// Subscription Card Component
// ============================================================================

function SubscriptionCard() {
  const { data: subscription, isLoading, error } = useSubscription();
  const createCheckout = useCreateCheckout();
  const cancelSub = useCancelSubscription();

  const handleUpgrade = async () => {
    try {
      const result = await createCheckout.mutateAsync({
        mode: 'subscription',
        successUrl: `${window.location.origin}/console/settings/billing?success=true`,
        cancelUrl: `${window.location.origin}/console/settings/billing?canceled=true`,
      });
      if (!result.url) {
        throw new Error('Checkout did not return a redirect URL');
      }
      window.location.href = result.url;
    } catch (err) {
      console.error('Failed to create checkout:', err);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardDescription>Subscription</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (!subscription) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Subscription
          </CardTitle>
          <CardDescription>Upgrade to get monthly credits and reduced pricing.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center text-center py-4">
            <Badge variant="secondary" className="mb-4">
              Pay-as-you-go
            </Badge>
            <p className="text-muted-foreground mb-4">
              You're currently on pay-as-you-go pricing. Subscribe for better rates.
            </p>
          </div>
        </CardContent>
        <CardFooter>
          <Button
            className="w-full"
            onClick={handleUpgrade}
            disabled={createCheckout.isPending}
          >
            {createCheckout.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Redirecting...
              </>
            ) : (
              <>
                <CreditCard className="mr-2 h-4 w-4" />
                Upgrade to Pro
              </>
            )}
          </Button>
        </CardFooter>
      </Card>
    );
  }

  const periodEnd = subscription.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd)
    : null;
  const daysUntilRenewal = periodEnd
    ? Math.ceil((periodEnd.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CreditCard className="h-5 w-5" />
          Subscription
        </CardTitle>
        <CardDescription>Your current subscription plan.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Status</span>
          <Badge variant={subscription.status === 'active' ? 'default' : 'secondary'}>
            {subscription.status}
          </Badge>
        </div>

        {subscription.creditsRemaining !== undefined && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Credits Remaining</span>
              <span className="font-mono">{subscription.creditsRemaining.toLocaleString()}</span>
            </div>
            <Progress value={Math.min((subscription.creditsRemaining / 10000) * 100, 100)} />
          </div>
        )}

        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {subscription.cancelAtPeriodEnd ? 'Cancels on' : 'Renews on'}
          </span>
          <span>{periodEnd ? periodEnd.toLocaleDateString() : '--'}</span>
        </div>

        {!subscription.cancelAtPeriodEnd && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="h-4 w-4" />
            {daysUntilRenewal} days until renewal
          </div>
        )}

        {subscription.cancelAtPeriodEnd && periodEnd && (
          <div className="flex items-center gap-2 p-3 bg-warning/10 rounded-lg text-warning text-sm">
            <AlertCircle className="h-4 w-4" />
            Your subscription will end on {periodEnd.toLocaleDateString()}
          </div>
        )}
      </CardContent>
      <CardFooter className="flex gap-2">
        <Button variant="outline" className="flex-1" asChild>
          <a href="/api/payments/connect/accounts/me/dashboard-link" target="_blank">
            <ExternalLink className="mr-2 h-4 w-4" />
            Manage in Stripe
          </a>
        </Button>
      </CardFooter>
    </Card>
  );
}

// ============================================================================
// Usage Summary Component
// ============================================================================

function UsageSummaryCard() {
  const [period, setPeriod] = useState<'7d' | '30d' | '90d'>('30d');

  const startDate = new Date();
  if (period === '7d') startDate.setDate(startDate.getDate() - 7);
  else if (period === '30d') startDate.setDate(startDate.getDate() - 30);
  else startDate.setDate(startDate.getDate() - 90);

  const { data: summary, isLoading, error } = useUsageSummary({
    startDate: startDate.toISOString(),
  });

  if (isLoading) {
    return (
      <Card className="col-span-2">
        <CardHeader>
          <CardDescription>Usage Summary</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="col-span-2 border-destructive/50">
        <CardHeader>
          <CardDescription>Usage Summary</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center justify-center py-8 text-center">
          <AlertCircle className="h-8 w-8 text-destructive mb-2" />
          <p className="text-sm text-muted-foreground">Failed to load usage data</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="col-span-2">
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Usage Summary</CardTitle>
          <CardDescription>Your usage over the selected period.</CardDescription>
        </div>
        <div className="flex gap-1">
          {(['7d', '30d', '90d'] as const).map((p) => (
            <Button
              key={p}
              variant={period === p ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setPeriod(p)}
            >
              {p}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {/* Stats Grid */}
        <div className="grid gap-4 md:grid-cols-3 mb-6">
          <div className="p-4 bg-muted/50 rounded-lg">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-muted-foreground">Total Spend</span>
              <TrendingDown className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="text-2xl font-bold font-mono">
              {summary?.currency ?? 'USD'} {((summary?.totalSpendMinor ?? 0) / 100).toFixed(2)}
            </p>
          </div>

          <div className="p-4 bg-muted/50 rounded-lg">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-muted-foreground">Credits Added</span>
              <TrendingUp className="h-4 w-4 text-success" />
            </div>
            <p className="text-2xl font-bold font-mono">
              {summary?.currency ?? 'USD'} {((summary?.totalCreditsMinor ?? 0) / 100).toFixed(2)}
            </p>
          </div>

          <div className="p-4 bg-muted/50 rounded-lg">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-muted-foreground">Total Runs</span>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="text-2xl font-bold">{summary?.runCount?.toLocaleString() ?? 0}</p>
          </div>
        </div>

        {/* Daily Usage Chart (simplified as bar representation) */}
        {(() => {
          const dailyUsage = summary?.dailyUsage ?? [];
          if (dailyUsage.length === 0) return null;

          const maxSpend = Math.max(
            ...dailyUsage.map((d) => d.spendMinor ?? 0),
            1,
          );

          return (
          <div className="space-y-2">
            <p className="text-sm font-medium">Daily Usage</p>
            <div className="flex items-end gap-1 h-24">
              {dailyUsage.slice(-14).map((day, i) => {
                const spendMinor = day.spendMinor ?? 0;
                const height = (spendMinor / maxSpend) * 100;
                return (
                  <div
                    key={day.date ?? i}
                    className="flex-1 bg-primary/80 rounded-t hover:bg-primary transition-colors cursor-pointer"
                    style={{ height: `${Math.max(height, 2)}%` }}
                    title={`${day.date ?? ''}: ${(spendMinor / 100).toFixed(2)} (${day.runCount ?? 0} runs)`}
                  />
                );
              })}
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>
                {
                  dailyUsage[Math.max(0, dailyUsage.length - 14)]
                    ?.date ?? ''
                }
              </span>
              <span>
                {dailyUsage[dailyUsage.length - 1]?.date ?? ''}
              </span>
            </div>
          </div>
          );
        })()}

        <Separator className="my-6" />

        {/* Usage by Helper */}
        {(() => {
          const byHelper = summary?.byHelper ?? [];
          if (byHelper.length === 0) return null;

          const maxSpend = Math.max(
            ...byHelper.map((h) => h.spendMinor ?? 0),
            1,
          );

          return (
          <div className="space-y-3">
            <p className="text-sm font-medium">Usage by Helper</p>
            {byHelper.map((helper) => {
              const spendMinor = helper.spendMinor ?? 0;
              const percentage = (spendMinor / maxSpend) * 100;
              return (
                <div key={helper.helperId} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="truncate max-w-[200px]">
                      {helper.helperName ?? helper.helperId}
                    </span>
                    <span className="font-mono">
                      {(spendMinor / 100).toFixed(2)} ({helper.runCount ?? 0} runs)
                    </span>
                  </div>
                  <Progress value={percentage} className="h-2" />
                </div>
              );
            })}
          </div>
          );
        })()}
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Transaction History Component
// ============================================================================

function TransactionHistory() {
  const [page, setPage] = useState(0);
  const limit = 10;

  const { data, isLoading, error } = useUsageHistory({
    limit,
    offset: page * limit,
  });

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Transaction History</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive/50">
        <CardHeader>
          <CardTitle>Transaction History</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-center justify-center py-8 text-center">
          <AlertCircle className="h-8 w-8 text-destructive mb-2" />
          <p className="text-sm text-muted-foreground">Failed to load transactions</p>
        </CardContent>
      </Card>
    );
  }

  const entries = data?.entries ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / limit);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Transaction History</CardTitle>
        <CardDescription>Recent ledger entries for your account.</CardDescription>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Activity className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground">No transactions yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {entries.map((entry) => (
              <div
                key={entry.entryId}
                className="flex items-center justify-between p-3 border rounded-lg"
              >
                <div className="flex items-center gap-3">
                  {entry.direction === 'credit' ? (
                    <div className="p-2 bg-success/10 rounded-full">
                      <TrendingUp className="h-4 w-4 text-success" />
                    </div>
                  ) : (
                    <div className="p-2 bg-muted rounded-full">
                      <TrendingDown className="h-4 w-4 text-muted-foreground" />
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-medium">
                      {entry.description || (entry.direction === 'credit' ? 'Credit' : 'Usage')}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {entry.createdAt
                        ? new Date(entry.createdAt).toLocaleString()
                        : '--'}
                    </p>
                  </div>
                </div>
                <div
                  className={`font-mono text-sm ${
                    entry.direction === 'credit' ? 'text-success' : ''
                  }`}
                >
                  {entry.direction === 'credit' ? '+' : '-'}
                  {entry.currency ?? 'USD'}{' '}
                  {((entry.amountMinor ?? 0) / 100).toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        )}

        {total > limit && (
          <div className="flex items-center justify-between mt-4 pt-4 border-t">
            <p className="text-sm text-muted-foreground">
              Page {page + 1} of {totalPages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages - 1}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Page Component
// ============================================================================

export default function BillingPage() {
  const { isSignedIn } = useAuth();
  const { currentTenant } = useAuthStore();
  const searchParams = useSearchParams();
  const { invalidateBalance } = useInvalidateCredits();

  // Check for success/cancelled states from Stripe redirect
  const [showSuccess, setShowSuccess] = useState(false);
  const creditsParam = searchParams.get('credits');

  useEffect(() => {
    if (creditsParam === 'success') {
      setShowSuccess(true);
      // Invalidate balance to refetch updated amount
      invalidateBalance();
      // Clean up URL
      window.history.replaceState({}, '', '/console/settings/billing');
    }
  }, [creditsParam, invalidateBalance]);

  if (!isSignedIn || !currentTenant) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <CreditCard className="h-16 w-16 text-muted-foreground/50 mb-4" />
        <h2 className="text-2xl font-bold tracking-tight">Welcome to Agent Commons</h2>
        <p className="text-muted-foreground mt-2">
          Please sign in and select a workspace to manage billing.
        </p>
        <Button asChild className="mt-6">
          <Link href="/sign-in">Sign In</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing & Usage"
        description="Manage your credits, subscription, and view usage analytics."
        actions={<CreditsTopUpDialog />}
      />

      {/* Success Banner */}
      {showSuccess && <SuccessBanner onDismiss={() => setShowSuccess(false)} />}

      <Tabs defaultValue="overview" className="space-y-6">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="transactions">Transactions</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          {/* Balance and Subscription */}
          <div className="grid gap-4 md:grid-cols-2">
            <BalanceWidget variant="full" />
            <SubscriptionCard />
          </div>

          {/* Usage Summary */}
          <div className="grid gap-4 md:grid-cols-2">
            <UsageSummaryCard />
          </div>
        </TabsContent>

        <TabsContent value="transactions">
          <TransactionHistory />
        </TabsContent>
      </Tabs>
    </div>
  );
}
