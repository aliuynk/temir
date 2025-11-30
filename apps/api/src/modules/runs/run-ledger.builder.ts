import type { HelperManifest, LedgerEntry } from '@ac/schemas';

import type { Run } from './domain/run.entity';

export type LedgerEntryInput = Omit<LedgerEntry, 'entry_id' | 'ts'> & {
  entry_id?: string;
  ts?: string;
};

/**
 * Build double-entry postings for a successful run:
 * - Debit tenant balance (prepaid liability bucket)
 * - Credit platform revenue (platform take % on per_run)
 * - Credit helper owner (remaining after platform take and dependency splits)
 * - Credit dependencies (royalties) per manifest split_pct, normalized if >100%
 */
export function buildRunLedgerEntries(run: Run, manifest: HelperManifest): LedgerEntryInput[] {
  const priceMinor = run.priceMinor;
  const currency = run.currency;
  const tenantBalanceAccount = `balance:tenant:${run.tenantId}`;

  const platformTakePct =
    manifest.pricing.model === 'per_run' ? (manifest.pricing.platform_take_pct ?? 20) : 0;
  const platformTakeMinor = Math.floor((priceMinor * platformTakePct) / 100);

  const availableForPublishers = Math.max(priceMinor - platformTakeMinor, 0);

  const dependencySplits = manifest.dependencies ?? [];
  const totalDepPct = dependencySplits.reduce((sum, dep) => sum + (dep.split_pct ?? 0), 0);
  const normalizationFactor = totalDepPct > 100 ? 100 / totalDepPct : 1;

  let allocatedToDeps = 0;
  const dependencyEntries: LedgerEntryInput[] = dependencySplits.map((dep) => {
    const pct = (dep.split_pct ?? 0) * normalizationFactor;
    const amount = Math.floor((availableForPublishers * pct) / 100);
    allocatedToDeps += amount;
    return {
      run_id: run.runId,
      account_id: `publisher:${dep.artifact}`,
      account_type: 'liability',
      direction: 'credit',
      minor: amount,
      currency,
      description: `Royalty for dependency ${dep.artifact}`,
      idempotency_key: `${run.runId}:dependency:${dep.artifact}`,
      metadata: { helperId: run.helperId, dependency: dep.artifact },
    };
  });

  const helperOwnerAccount = manifest.owner_account_id ?? run.helperId;
  let helperAmount = Math.max(availableForPublishers - allocatedToDeps, 0);

  const helperEntry: LedgerEntryInput = {
    run_id: run.runId,
    account_id: `publisher:${helperOwnerAccount}`,
    account_type: 'liability',
    direction: 'credit',
    minor: helperAmount,
    currency,
    description: 'Helper owner accrual',
    idempotency_key: `${run.runId}:publisher:${helperOwnerAccount}`,
    metadata: { helperId: run.helperId },
  };

  const credits: LedgerEntryInput[] = [
    {
      run_id: run.runId,
      account_id: `platform_revenue`,
      account_type: 'revenue',
      direction: 'credit',
      minor: platformTakeMinor,
      currency,
      description: 'Platform take',
      idempotency_key: `${run.runId}:platform_take`,
      metadata: { helperId: run.helperId },
    },
    helperEntry,
    ...dependencyEntries.filter((entry) => entry.minor > 0),
  ];

  const creditsTotal = credits.reduce((sum, entry) => sum + entry.minor, 0);
  const imbalance = priceMinor - creditsTotal;
  if (imbalance !== 0) {
    helperEntry.minor += imbalance;
  }

  const debit: LedgerEntryInput = {
    run_id: run.runId,
    account_id: tenantBalanceAccount,
    account_type: 'liability',
    direction: 'debit',
    minor: priceMinor,
    currency,
    description: 'Helper run charge',
    idempotency_key: `${run.runId}:receivable`,
    metadata: { helperId: run.helperId },
  };

  return [debit, ...credits];
}
