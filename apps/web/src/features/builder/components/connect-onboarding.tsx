'use client';

import { useState } from 'react';
import { useUser } from '@clerk/nextjs';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
} from '@ac/ui';
import {
  useAccountStatus,
  useCreateConnectedAccount,
  useOnboardingLink,
} from '@/features/console/hooks/use-builder';
import { getBuilderOnboardingStatus } from '@ac/api-client';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  User,
  Wallet,
  XCircle,
} from 'lucide-react';

// ============================================================================
// Types
// ============================================================================

type OnboardingStatus = ReturnType<typeof getBuilderOnboardingStatus>;

interface ConnectOnboardingProps {
  onComplete?: () => void;
}

// ============================================================================
// Country Selection
// ============================================================================

const SUPPORTED_COUNTRIES = [
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'IE', name: 'Ireland' },
  { code: 'SG', name: 'Singapore' },
  { code: 'JP', name: 'Japan' },
];

// ============================================================================
// Status Badge Component
// ============================================================================

interface StatusBadgeProps {
  status: OnboardingStatus;
}

const STATUS_CONFIG: Record<
  OnboardingStatus,
  {
    label: string;
    icon: typeof AlertCircle;
    className: string;
  }
> = {
  not_started: {
    label: 'Not Started',
    icon: XCircle,
    className: 'bg-muted text-muted-foreground',
  },
  incomplete: {
    label: 'Incomplete',
    icon: AlertCircle,
    className: 'bg-warning/10 text-warning',
  },
  pending_verification: {
    label: 'Pending Verification',
    icon: Loader2,
    className: 'bg-primary/10 text-primary',
  },
  complete: {
    label: 'Complete',
    icon: CheckCircle2,
    className: 'bg-success/10 text-success',
  },
  restricted: {
    label: 'Restricted',
    icon: AlertCircle,
    className: 'bg-destructive/10 text-destructive',
  },
  none: {
    label: 'Not Connected',
    icon: XCircle,
    className: 'bg-muted text-muted-foreground',
  },
  pending: {
    label: 'Pending',
    icon: Loader2,
    className: 'bg-primary/10 text-primary',
  },
};

function StatusBadge({ status }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status];
  const Icon = config.icon;

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium',
        config.className,
      )}
    >
      <Icon
        className={cn(
          'h-3.5 w-3.5',
          (status === 'pending_verification' || status === 'pending') &&
            'animate-spin',
        )}
      />
      {config.label}
    </div>
  );
}

// ============================================================================
// Create Account Dialog
// ============================================================================

interface CreateAccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

function CreateAccountDialog({ open, onOpenChange, onSuccess }: CreateAccountDialogProps) {
  const { user } = useUser();
  const createAccount = useCreateConnectedAccount();

  const [email, setEmail] = useState(user?.primaryEmailAddress?.emailAddress ?? '');
  const [country, setCountry] = useState('US');
  const [businessType, setBusinessType] = useState<'individual' | 'company'>('individual');

  const handleCreate = async () => {
    try {
      await createAccount.mutateAsync({
        email,
        country,
        businessType,
      });
      onOpenChange(false);
      onSuccess();
    } catch (error) {
      console.error('Failed to create account:', error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wallet className="h-5 w-5" />
            Set Up Payout Account
          </DialogTitle>
          <DialogDescription>
            Create a Stripe Express account to receive earnings from your helpers.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Email */}
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          {/* Country */}
          <div className="space-y-2">
            <Label htmlFor="country">Country</Label>
            <Select value={country} onValueChange={setCountry}>
              <SelectTrigger>
                <SelectValue placeholder="Select country" />
              </SelectTrigger>
              <SelectContent>
                {SUPPORTED_COUNTRIES.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Your country determines tax requirements and payout methods.
            </p>
          </div>

          {/* Business Type */}
          <div className="space-y-2">
            <Label>Account Type</Label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setBusinessType('individual')}
                className={cn(
                  'flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-colors',
                  businessType === 'individual'
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/50',
                )}
              >
                <User className="h-6 w-6" />
                <span className="text-sm font-medium">Individual</span>
              </button>
              <button
                type="button"
                onClick={() => setBusinessType('company')}
                className={cn(
                  'flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-colors',
                  businessType === 'company'
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/50',
                )}
              >
                <Building2 className="h-6 w-6" />
                <span className="text-sm font-medium">Company</span>
              </button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={!email || !country || createAccount.isPending}
          >
            {createAccount.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Creating...
              </>
            ) : (
              <>
                Continue to Stripe
                <ArrowRight className="ml-2 h-4 w-4" />
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export function ConnectOnboarding({ onComplete }: ConnectOnboardingProps) {
  const { data: account, isLoading, error, refetch } = useAccountStatus();
  const getLink = useOnboardingLink();

  const [showCreateDialog, setShowCreateDialog] = useState(false);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive/50">
        <CardContent className="flex flex-col items-center justify-center py-12 text-center">
          <AlertCircle className="h-12 w-12 text-destructive mb-4" />
          <p className="text-lg font-medium">Failed to load account status</p>
          <p className="text-muted-foreground mt-1">{error.message}</p>
          <Button variant="outline" className="mt-4" onClick={() => refetch()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const status = account ? getBuilderOnboardingStatus(account) : 'not_started';
  const message = getOnboardingMessage(status);

  const handleContinueOnboarding = async () => {
    try {
      const result = await getLink.mutateAsync({
        refreshUrl: `${window.location.origin}/console/settings/earnings`,
        returnUrl: `${window.location.origin}/console/settings/earnings?onboarding=complete`,
      });
      if (!result.url) {
        throw new Error('Onboarding link did not include a redirect URL');
      }
      window.location.href = result.url;
    } catch (error) {
      console.error('Failed to get onboarding link:', error);
    }
  };

  const handleAccountCreated = async () => {
    // After account creation, get the onboarding link
    await refetch();
    handleContinueOnboarding();
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="h-5 w-5" />
                Payout Account
              </CardTitle>
              <CardDescription className="mt-1">{message}</CardDescription>
            </div>
            <StatusBadge status={status} />
          </div>
        </CardHeader>

        <CardContent>
          {/* Progress Steps */}
          <div className="flex items-center gap-4 py-4">
            {/* Step 1: Create Account */}
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  'h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium',
                  status === 'not_started'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-success text-success-foreground',
                )}
              >
                {status === 'not_started' ? '1' : <Check className="h-4 w-4" />}
              </div>
              <span className="text-sm font-medium">Create Account</span>
            </div>

            <div className="flex-1 h-px bg-border" />

            {/* Step 2: Complete Details */}
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  'h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium',
                  status === 'not_started'
                    ? 'bg-muted text-muted-foreground'
                    : status === 'incomplete'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-success text-success-foreground',
                )}
              >
                {status === 'complete' || status === 'pending_verification' ? (
                  <Check className="h-4 w-4" />
                ) : (
                  '2'
                )}
              </div>
              <span className="text-sm font-medium">Complete Details</span>
            </div>

            <div className="flex-1 h-px bg-border" />

            {/* Step 3: Verification */}
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  'h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium',
                  status === 'complete'
                    ? 'bg-success text-success-foreground'
                    : status === 'pending_verification'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground',
                )}
              >
                {status === 'complete' ? <Check className="h-4 w-4" /> : '3'}
              </div>
              <span className="text-sm font-medium">Verification</span>
            </div>
          </div>

          {/* Requirements */}
          {account?.requirementsCurrentlyDue &&
            account.requirementsCurrentlyDue.length > 0 && (
              <div className="mt-4 p-4 bg-warning/10 border border-warning/20 rounded-lg">
                <p className="text-sm font-medium text-warning flex items-center gap-2">
                  <AlertCircle className="h-4 w-4" />
                  Action Required
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  Complete the following to enable payouts:
                </p>
                <ul className="text-sm text-muted-foreground mt-2 list-disc list-inside">
                  {account.requirementsCurrentlyDue.slice(0, 3).map((req) => (
                    <li key={req}>{req.replace(/_/g, ' ')}</li>
                  ))}
                  {account.requirementsCurrentlyDue.length > 3 && (
                    <li>and {account.requirementsCurrentlyDue.length - 3} more...</li>
                  )}
                </ul>
              </div>
            )}
        </CardContent>

        <CardFooter className="border-t bg-muted/50">
          {status === 'not_started' ? (
            <Button className="w-full" onClick={() => setShowCreateDialog(true)}>
              Get Started
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          ) : status === 'incomplete' || status === 'pending_verification' ? (
            <Button
              className="w-full"
              onClick={handleContinueOnboarding}
              disabled={getLink.isPending}
            >
              {getLink.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading...
                </>
              ) : (
                <>
                  Continue Setup
                  <ExternalLink className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          ) : (
            <div className="w-full flex items-center justify-center gap-2 text-success">
              <CheckCircle2 className="h-5 w-5" />
              <span className="font-medium">Ready to receive payouts</span>
            </div>
          )}
        </CardFooter>
      </Card>

      {/* Create Account Dialog */}
      <CreateAccountDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        onSuccess={handleAccountCreated}
      />
    </>
  );
}

function getOnboardingMessage(status: OnboardingStatus): string {
  switch (status) {
    case 'complete':
      return 'Your payout account is fully set up and ready to receive earnings.';
    case 'pending_verification':
    case 'pending':
      return 'Stripe is verifying your details. You can continue running helpers while this completes.';
    case 'incomplete':
      return 'Finish providing your details in Stripe to enable payouts.';
    case 'restricted':
      return 'Your payout account is restricted. Please review the required actions in Stripe.';
    case 'none':
    case 'not_started':
    default:
      return 'Connect a Stripe account to receive payouts from your helpers.';
  }
}

export default ConnectOnboarding;
