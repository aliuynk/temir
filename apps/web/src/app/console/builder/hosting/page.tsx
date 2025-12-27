'use client';

import { Separator, toast } from '@temir/ui';
import { Server } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState, useEffect } from 'react';

import {
  HostingBalanceCard,
  HostingPackagesDialog,
  HostingUsageTable,
  useInvalidateHostingQueries,
} from '@/features/hosting-credits';

export default function HostingCreditsPage() {
  const [isPackagesOpen, setIsPackagesOpen] = useState(false);
  const searchParams = useSearchParams();
  const invalidateQueries = useInvalidateHostingQueries();

  // Handle success/cancelled URL params from Stripe redirect
  useEffect(() => {
    const success = searchParams.get('success');
    const cancelled = searchParams.get('cancelled');

    if (success === 'true') {
      toast.success('Hosting credits added successfully!');
      invalidateQueries();
      // Clean up URL
      window.history.replaceState({}, '', '/console/builder/hosting');
    } else if (cancelled === 'true') {
      toast.info('Payment cancelled.');
      window.history.replaceState({}, '', '/console/builder/hosting');
    }
  }, [searchParams, invalidateQueries]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
          <Server className="h-8 w-8" />
          Hosting Credits
        </h1>
        <p className="text-muted-foreground mt-2">
          Manage your hosting credits for running L2/L3 helpers on platform infrastructure.
        </p>
      </div>

      <Separator />

      {/* Main Content */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Balance Card */}
        <div className="lg:col-span-1">
          <HostingBalanceCard onAddCredits={() => setIsPackagesOpen(true)} />
        </div>

        {/* Info Card */}
        <div className="lg:col-span-2">
          <div className="rounded-lg border p-6 space-y-4">
            <h3 className="font-semibold text-lg">How Hosting Credits Work</h3>
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>
                <strong>What are hosting credits?</strong> Hosting credits pay for the
                infrastructure costs of running your L2 (Native Container) and L3 (Trusted
                Container) helpers on our Kubernetes platform.
              </p>
              <p>
                <strong>When are they charged?</strong> Credits are deducted after each successful
                run based on the resource profile used and actual execution time.
              </p>
              <p>
                <strong>Resource Profiles:</strong>
              </p>
              <ul className="list-disc list-inside ml-4 space-y-1">
                <li>
                  <code className="bg-muted px-1 rounded">container_small</code> — 0.25 CPU, 256Mi
                  RAM, ~$0.06/min
                </li>
                <li>
                  <code className="bg-muted px-1 rounded">container_medium</code> — 1 CPU, 1Gi RAM,
                  ~$0.30/min
                </li>
                <li>
                  <code className="bg-muted px-1 rounded">container_large</code> — 4 CPU, 8Gi RAM,
                  ~$1.20/min
                </li>
                <li>
                  <code className="bg-muted px-1 rounded">job_medium</code> — 2 CPU, 4Gi RAM,
                  ~$0.60/min (for batch jobs)
                </li>
              </ul>
              <p>
                <strong>L1 Helpers:</strong> External webhook helpers (L1) don't consume hosting
                credits as they run on external systems.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Usage History */}
      <HostingUsageTable limit={25} />

      {/* Packages Dialog */}
      <HostingPackagesDialog open={isPackagesOpen} onOpenChange={setIsPackagesOpen} />
    </div>
  );
}
