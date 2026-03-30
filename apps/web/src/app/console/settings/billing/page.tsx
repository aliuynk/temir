import { Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from '@temir/ui';
import { CreditCard, Sparkles } from 'lucide-react';

import BillingPageClient from './billing-page.client';

export default function BillingPage() {
  const billingEnabled = process.env.BILLING_ENABLED !== 'false';

  if (!billingEnabled) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Billing & Usage"
          description="Billing is disabled during private preview."
        />

        <Card className="border-border/60 bg-card/80">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5" />
              Private Preview
            </CardTitle>
            <CardDescription>
              All helpers currently run for free. Credits, subscriptions, and Stripe checkout are
              paused until billing is re-enabled.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-start gap-3 text-sm text-muted-foreground">
            <CreditCard className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Run pricing and ledger billing are disabled platform-wide in this environment. You
              can continue publishing helpers, installing them, and exercising end-to-end runtime
              flows without funding balances.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <BillingPageClient />;
}
