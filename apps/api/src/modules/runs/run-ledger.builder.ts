import { createHash } from 'node:crypto';

import type { HelperManifest, LedgerEntry } from '@temir/schemas';

import type { Run } from './domain/run.entity';

export type LedgerEntryInput = Omit<LedgerEntry, 'entry_id' | 'ts'> & {
  entry_id?: string;
  ts?: string;
};

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

function buildRefundReversalIdempotencyKey(refundId: string, originalKey: string): string {
  const candidate = `refund:${refundId}:${originalKey}`;
  if (candidate.length <= 255) {
    return candidate;
  }
  return `refund:${refundId}:sha256:${sha256Hex(originalKey).slice(0, 32)}`;
}

export function isPlatformHostedHelper(manifest: HelperManifest): boolean {
  const hostLevel = manifest.host_requirements?.level ?? 'L1';
  const runtime = manifest.host_requirements?.runtime;
  return (hostLevel === 'L2' || hostLevel === 'L3') && !runtime;
}

/**
 * Build hosting cost ledger entries for platform-hosted helpers.
 * Debit builder hosting credits and credit platform cost recovery.
 *
 * This is intentionally pure (no DB calls). Callers must provide the helper owner's tenant ID
 * if available; otherwise hosting postings are skipped (matching RunsService behavior).
 */
export function buildHostingCostLedgerEntries(params: {
  run: Run;
  manifest: HelperManifest;
  ownerTenantId?: string | null;
}): LedgerEntryInput[] {
  const platformCostMinor = params.run.platformCostMinor ?? 0;
  if (platformCostMinor <= 0) {
    return [];
  }

  if (!isPlatformHostedHelper(params.manifest)) {
    return [];
  }

  if (!params.ownerTenantId) {
    return [];
  }

  const hostingAccount = `hosting:tenant:${params.ownerTenantId}`;
  const currency = params.run.currency;

  const debit: LedgerEntryInput = {
    run_id: params.run.runId,
    account_id: hostingAccount,
    account_type: 'liability',
    direction: 'debit',
    minor: platformCostMinor,
    currency,
    description: 'Platform hosting cost',
    idempotency_key: `${params.run.runId}:hosting:${params.ownerTenantId}`,
    metadata: { helperId: params.run.helperId },
  };

  const credit: LedgerEntryInput = {
    run_id: params.run.runId,
    account_id: 'platform_cost_recovery',
    account_type: 'revenue',
    direction: 'credit',
    minor: platformCostMinor,
    currency,
    description: 'Platform hosting cost recovery',
    idempotency_key: `${params.run.runId}:platform_cost_recovery`,
    metadata: { helperId: params.run.helperId },
  };

  return [debit, credit];
}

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

/**
 * Build the canonical, full successful-run ledger posting (including hosting cost postings).
 *
 * The caller must provide `ownerTenantId` to enable hosting cost postings.
 */
export function buildSuccessfulRunLedgerEntries(params: {
  run: Run;
  manifest: HelperManifest;
  ownerTenantId?: string | null;
}): LedgerEntryInput[] {
  const base = buildRunLedgerEntries(params.run, params.manifest);
  const hosting = buildHostingCostLedgerEntries({
    run: params.run,
    manifest: params.manifest,
    ownerTenantId: params.ownerTenantId,
  });
  return hosting.length > 0 ? [...base, ...hosting] : base;
}

export function buildRefundReversalLedgerEntriesFromOriginal(params: {
  runId: string;
  refundId: string;
  reason?: string | null;
  originalEntries: LedgerEntryInput[];
}): LedgerEntryInput[] {
  const reasonSuffix = params.reason ? `: ${params.reason}` : '';

  return params.originalEntries
    .filter((entry) => entry.minor > 0)
    .map((entry) => ({
      run_id: params.runId,
      account_id: entry.account_id,
      account_type: entry.account_type,
      direction: entry.direction === 'debit' ? 'credit' : 'debit',
      minor: entry.minor,
      currency: entry.currency,
      description: `Refund ${params.refundId}${reasonSuffix} reversing ${entry.description ?? 'posting'}`,
      idempotency_key: buildRefundReversalIdempotencyKey(params.refundId, entry.idempotency_key),
      metadata: {
        ...(entry.metadata ?? {}),
        refundId: params.refundId,
        refundReason: params.reason ?? undefined,
        originalIdempotencyKey: entry.idempotency_key,
      },
    }));
}

/**
 * Build a deterministic reversal posting for a previously-successful run.
 *
 * This should be used for refunds so that:
 * - Ledger reversals are complete (includes hosting entries when applicable)
 * - Reversal idempotency keys are stable and derived from `refundId`
 */
export function buildRefundReversalLedgerEntries(params: {
  run: Run;
  manifest: HelperManifest;
  ownerTenantId?: string | null;
  refundId: string;
  reason?: string | null;
}): LedgerEntryInput[] {
  const original = buildSuccessfulRunLedgerEntries({
    run: params.run,
    manifest: params.manifest,
    ownerTenantId: params.ownerTenantId,
  });

  return buildRefundReversalLedgerEntriesFromOriginal({
    runId: params.run.runId,
    refundId: params.refundId,
    reason: params.reason ?? null,
    originalEntries: original,
  });
}
