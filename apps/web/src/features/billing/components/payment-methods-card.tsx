'use client';

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  cn,
} from '@ac/ui';
import {
  AlertCircle,
  CreditCard,
  ExternalLink,
  Loader2,
  Plus,
  Settings,
} from 'lucide-react';

import {
  usePaymentMethods,
  useCreatePortalSession,
  type PaymentMethod,
} from '../hooks/use-billing-v2';

// ============================================================================
// Types
// ============================================================================

interface PaymentMethodsCardProps {
  className?: string;
}

// ============================================================================
// Card Brand Icons
// ============================================================================

const cardBrandIcons: Record<string, string> = {
  visa: '💳',
  mastercard: '💳',
  amex: '💳',
  discover: '💳',
  default: '💳',
};

function getCardBrandIcon(brand: string): string {
  return cardBrandIcons[brand.toLowerCase()] ?? cardBrandIcons['default'] ?? '💳';
}

function formatCardBrand(brand: string): string {
  const brands: Record<string, string> = {
    visa: 'Visa',
    mastercard: 'Mastercard',
    amex: 'American Express',
    discover: 'Discover',
    diners: 'Diners Club',
    jcb: 'JCB',
    unionpay: 'UnionPay',
  };
  return brands[brand.toLowerCase()] ?? brand;
}

// ============================================================================
// Payment Method Item
// ============================================================================

function PaymentMethodItem({ method }: { method: PaymentMethod }) {
  if (!method.card) {
    return null;
  }

  const isExpired = (() => {
    const now = new Date();
    const expDate = new Date(method.card.expYear, method.card.expMonth - 1);
    return expDate < now;
  })();

  return (
    <div
      className={cn(
        'flex items-center justify-between p-4 border rounded-lg',
        method.isDefault && 'border-primary bg-primary/5',
        isExpired && 'border-warning bg-warning/5',
      )}
    >
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-md bg-muted flex items-center justify-center text-lg">
          {getCardBrandIcon(method.card.brand)}
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-medium">
              {formatCardBrand(method.card.brand)} •••• {method.card.last4}
            </span>
            {method.isDefault && (
              <Badge variant="secondary" className="text-xs">
                Default
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>
              Expires {method.card.expMonth.toString().padStart(2, '0')}/{method.card.expYear}
            </span>
            {isExpired && (
              <Badge variant="destructive" className="text-xs">
                Expired
              </Badge>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Skeleton Loader
// ============================================================================

function PaymentMethodsSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 p-4 border rounded-lg">
          <Skeleton className="h-10 w-10 rounded-md" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// Empty State
// ============================================================================

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-4">
        <CreditCard className="h-6 w-6 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-medium">No payment methods</h3>
      <p className="text-sm text-muted-foreground mt-1 mb-4 max-w-sm">
        Add a payment method to purchase credits or subscribe to plans.
      </p>
      <Button onClick={onAdd}>
        <Plus className="mr-2 h-4 w-4" />
        Add payment method
      </Button>
    </div>
  );
}

// ============================================================================
// Error State
// ============================================================================

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <div className="h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
        <AlertCircle className="h-6 w-6 text-destructive" />
      </div>
      <h3 className="text-lg font-medium">Failed to load payment methods</h3>
      <p className="text-sm text-muted-foreground mt-1 mb-4">
        There was an error loading your payment methods.
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export function PaymentMethodsCard({ className }: PaymentMethodsCardProps) {
  const { data, isLoading, error, refetch } = usePaymentMethods();
  const createPortal = useCreatePortalSession();

  const handleManagePayments = async () => {
    try {
      const session = await createPortal.mutateAsync({
        flowType: 'payment_method_update',
      });
      window.location.href = session.url;
    } catch (err) {
      console.error('Failed to open payment management:', err);
    }
  };

  const handleAddPayment = async () => {
    try {
      const session = await createPortal.mutateAsync({
        flowType: 'payment_method_update',
      });
      window.location.href = session.url;
    } catch (err) {
      console.error('Failed to open payment management:', err);
    }
  };

  return (
    <Card className={cn(className)}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-5 w-5" />
              Payment Methods
            </CardTitle>
            <CardDescription>
              Manage your payment methods and billing info.
            </CardDescription>
          </div>
          {data && data.paymentMethods.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleManagePayments}
              disabled={createPortal.isPending}
            >
              {createPortal.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Settings className="mr-2 h-4 w-4" />
              )}
              Manage
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading && <PaymentMethodsSkeleton />}

        {error && <ErrorState onRetry={() => refetch()} />}

        {!isLoading &&
          !error &&
          data?.paymentMethods.length === 0 && (
            <EmptyState onAdd={handleAddPayment} />
          )}

        {!isLoading && !error && data && data.paymentMethods.length > 0 && (
          <div className="space-y-3">
            {data.paymentMethods.map((method) => (
              <PaymentMethodItem key={method.paymentMethodId} method={method} />
            ))}

            <Button
              variant="ghost"
              className="w-full"
              onClick={handleAddPayment}
              disabled={createPortal.isPending}
            >
              <Plus className="mr-2 h-4 w-4" />
              Add payment method
            </Button>
          </div>
        )}

        <div className="mt-4 pt-4 border-t">
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={handleManagePayments}
            disabled={createPortal.isPending}
          >
            <ExternalLink className="mr-2 h-4 w-4" />
            Open billing portal
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default PaymentMethodsCard;

