import type { HelperManifest } from '@temir/schemas';

import { RunStatus } from './domain/run-status';
import type { Run } from './domain/run.entity';
import {
  buildHostingCostLedgerEntries,
  buildRefundReversalLedgerEntriesFromOriginal,
  buildRunLedgerEntries,
  buildSuccessfulRunLedgerEntries,
} from './run-ledger.builder';

describe('buildRunLedgerEntries', () => {
  // ─────────────────────────────────────────────────────────────────────────────
  // Test Helpers
  // ─────────────────────────────────────────────────────────────────────────────
  const makeRun = (overrides: Partial<Run> = {}): Run => ({
    runId: 'run_test_123',
    tenantId: 'tenant_abc',
    installId: 'install_456',
    helperId: 'invoice-helper',
    helperVersion: '1.0.0',
    surface: 'api',
    status: RunStatus.Succeeded,
    priceMinor: 100,
    currency: 'USD',
    integrationKeyId: null,
    inputs: {},
    outputs: {},
    policySnapshot: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    receiptId: null,
    hostId: null,
    platformCostMinor: 0,
    error: null,
    ...overrides,
    parentRunId: overrides.parentRunId ?? null,
    runGroupId: overrides.runGroupId ?? null,
    runDepth: overrides.runDepth ?? 0,
  });

  const makeManifest = (overrides: Partial<HelperManifest> = {}): HelperManifest =>
    ({
      schema: 'temir.manifest.v1',
      name: 'invoice-helper',
      version: '1.0.0',
      description: 'Test helper',
      surfaces: ['api'],
      owner_account_id: 'alice',
      inputs: [],
      outputs: [],
      pricing: {
        model: 'per_run',
        amount_minor: 100,
        currency: 'USD',
        platform_take_pct: 20,
      },
      dependencies: [],
      host_requirements: { level: 'L1' },
      ...overrides,
    }) as HelperManifest;

  // ─────────────────────────────────────────────────────────────────────────────
  // Core Invariant: Double-Entry Must Balance
  // ─────────────────────────────────────────────────────────────────────────────
  describe('double-entry balance invariant', () => {
    it('should always have debits equal credits', () => {
      const run = makeRun({ priceMinor: 100 });
      const manifest = makeManifest();

      const entries = buildRunLedgerEntries(run, manifest);

      const debits = entries
        .filter((e) => e.direction === 'debit')
        .reduce((sum, e) => sum + e.minor, 0);
      const credits = entries
        .filter((e) => e.direction === 'credit')
        .reduce((sum, e) => sum + e.minor, 0);

      expect(debits).toBe(credits);
      expect(debits).toBe(100);
    });

    it('should balance with multiple dependencies', () => {
      const run = makeRun({ priceMinor: 1000 });
      const manifest = makeManifest({
        pricing: {
          model: 'per_run',
          amount_minor: 1000,
          currency: 'USD',
          platform_take_pct: 20,
        },
        dependencies: [
          { artifact: 'pdf-reader', version: '1.0', split_pct: 10, required: true },
          { artifact: 'ocr-engine', version: '2.0', split_pct: 15, required: true },
          { artifact: 'xero-connector', version: '1.5', split_pct: 5, required: true },
        ],
      });

      const entries = buildRunLedgerEntries(run, manifest);

      const debits = entries
        .filter((e) => e.direction === 'debit')
        .reduce((sum, e) => sum + e.minor, 0);
      const credits = entries
        .filter((e) => e.direction === 'credit')
        .reduce((sum, e) => sum + e.minor, 0);

      expect(debits).toBe(credits);
      expect(debits).toBe(1000);
    });

    it('should balance with zero price', () => {
      const run = makeRun({ priceMinor: 0 });
      const manifest = makeManifest({
        pricing: {
          model: 'per_run',
          amount_minor: 0,
          currency: 'USD',
          platform_take_pct: 20,
        },
      });

      const entries = buildRunLedgerEntries(run, manifest);

      const debits = entries
        .filter((e) => e.direction === 'debit')
        .reduce((sum, e) => sum + e.minor, 0);
      const credits = entries
        .filter((e) => e.direction === 'credit')
        .reduce((sum, e) => sum + e.minor, 0);

      expect(debits).toBe(credits);
      expect(debits).toBe(0);
    });

    it('should balance when dependency splits exceed 100% (normalization)', () => {
      const run = makeRun({ priceMinor: 1000 });
      const manifest = makeManifest({
        pricing: {
          model: 'per_run',
          amount_minor: 1000,
          currency: 'USD',
          platform_take_pct: 20,
        },
        dependencies: [
          { artifact: 'dep1', version: '1.0', split_pct: 60, required: true },
          { artifact: 'dep2', version: '1.0', split_pct: 60, required: true },
        ],
      });

      const entries = buildRunLedgerEntries(run, manifest);

      const debits = entries
        .filter((e) => e.direction === 'debit')
        .reduce((sum, e) => sum + e.minor, 0);
      const credits = entries
        .filter((e) => e.direction === 'credit')
        .reduce((sum, e) => sum + e.minor, 0);

      expect(debits).toBe(credits);
      expect(debits).toBe(1000);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Platform Take Calculation
  // ─────────────────────────────────────────────────────────────────────────────
  describe('platform take calculation', () => {
    it('should calculate platform take as percentage of run price', () => {
      const run = makeRun({ priceMinor: 100 });
      const manifest = makeManifest({
        pricing: {
          model: 'per_run',
          amount_minor: 100,
          currency: 'USD',
          platform_take_pct: 20,
        },
      });

      const entries = buildRunLedgerEntries(run, manifest);
      const platformEntry = entries.find((e) => e.account_id === 'platform_revenue');

      expect(platformEntry).toBeDefined();
      expect(platformEntry!.minor).toBe(20);
      expect(platformEntry!.direction).toBe('credit');
      expect(platformEntry!.account_type).toBe('revenue');
    });

    it('should default to 20% platform take when not specified', () => {
      const run = makeRun({ priceMinor: 500 });
      const manifest = makeManifest({
        pricing: {
          model: 'per_run',
          amount_minor: 500,
          currency: 'USD',
          // platform_take_pct not specified
        } as HelperManifest['pricing'],
      });

      const entries = buildRunLedgerEntries(run, manifest);
      const platformEntry = entries.find((e) => e.account_id === 'platform_revenue');

      expect(platformEntry!.minor).toBe(100); // 20% of 500
    });

    it('should handle 0% platform take', () => {
      const run = makeRun({ priceMinor: 100 });
      const manifest = makeManifest({
        pricing: {
          model: 'per_run',
          amount_minor: 100,
          currency: 'USD',
          platform_take_pct: 0,
        },
      });

      const entries = buildRunLedgerEntries(run, manifest);
      const platformEntry = entries.find((e) => e.account_id === 'platform_revenue');

      expect(platformEntry!.minor).toBe(0);
    });

    it('should not take platform fee for non per_run pricing models', () => {
      const run = makeRun({ priceMinor: 100 });
      const manifest = makeManifest({
        pricing: {
          model: 'hybrid',
          base_minor: 50,
          per_run_minor: 25,
          currency: 'USD',
        },
      });

      const entries = buildRunLedgerEntries(run, manifest);
      const platformEntry = entries.find((e) => e.account_id === 'platform_revenue');

      expect(platformEntry!.minor).toBe(0);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Helper Owner Accrual
  // ─────────────────────────────────────────────────────────────────────────────
  describe('helper owner accrual', () => {
    it('should credit helper owner with remaining after platform take', () => {
      const run = makeRun({ priceMinor: 100 });
      const manifest = makeManifest({
        owner_account_id: 'alice',
        pricing: {
          model: 'per_run',
          amount_minor: 100,
          currency: 'USD',
          platform_take_pct: 20,
        },
        dependencies: [],
      });

      const entries = buildRunLedgerEntries(run, manifest);
      const ownerEntry = entries.find((e) => e.account_id === 'publisher:alice');

      expect(ownerEntry).toBeDefined();
      expect(ownerEntry!.minor).toBe(80); // 100 - 20 platform take
      expect(ownerEntry!.direction).toBe('credit');
      expect(ownerEntry!.account_type).toBe('liability');
    });

    it('should use helperId when owner_account_id is not set', () => {
      const run = makeRun({ priceMinor: 100 });
      const manifest = makeManifest({
        owner_account_id: undefined,
        pricing: {
          model: 'per_run',
          amount_minor: 100,
          currency: 'USD',
          platform_take_pct: 20,
        },
      });
      // Remove owner_account_id to test fallback
      delete (manifest as any).owner_account_id;

      const entries = buildRunLedgerEntries(run, manifest);
      const ownerEntry = entries.find((e) => e.account_id === 'publisher:invoice-helper');

      expect(ownerEntry).toBeDefined();
      expect(ownerEntry!.minor).toBe(80);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Dependency Royalties
  // ─────────────────────────────────────────────────────────────────────────────
  describe('dependency royalties', () => {
    it('should split remaining to dependencies based on split_pct', () => {
      const run = makeRun({ priceMinor: 1000 });
      const manifest = makeManifest({
        owner_account_id: 'alice',
        pricing: {
          model: 'per_run',
          amount_minor: 1000,
          currency: 'USD',
          platform_take_pct: 20,
        },
        dependencies: [{ artifact: 'pdf-reader', version: '1.0', split_pct: 25, required: true }],
      });

      const entries = buildRunLedgerEntries(run, manifest);

      // Platform take: 20% of 1000 = 200
      // Available for publishers: 800
      // pdf-reader gets 25% of 800 = 200
      // alice gets remainder: 800 - 200 = 600

      const pdfReaderEntry = entries.find((e) => e.account_id === 'publisher:pdf-reader');
      const aliceEntry = entries.find((e) => e.account_id === 'publisher:alice');

      expect(pdfReaderEntry).toBeDefined();
      expect(pdfReaderEntry!.minor).toBe(200);
      expect(aliceEntry!.minor).toBe(600);
    });

    it('should normalize dependency splits when they exceed 100%', () => {
      const run = makeRun({ priceMinor: 1000 });
      const manifest = makeManifest({
        owner_account_id: 'alice',
        pricing: {
          model: 'per_run',
          amount_minor: 1000,
          currency: 'USD',
          platform_take_pct: 20,
        },
        dependencies: [
          { artifact: 'dep1', version: '1.0', split_pct: 80, required: true },
          { artifact: 'dep2', version: '1.0', split_pct: 80, required: true },
        ],
      });

      const entries = buildRunLedgerEntries(run, manifest);

      // Total dep pct: 160%, normalization factor: 100/160 = 0.625
      // Available for publishers: 1000 - 200 = 800
      // Each dep gets (80 * 0.625)% = 50% of 800 = 400

      const dep1Entry = entries.find((e) => e.account_id === 'publisher:dep1');
      const dep2Entry = entries.find((e) => e.account_id === 'publisher:dep2');

      expect(dep1Entry!.minor).toBe(400);
      expect(dep2Entry!.minor).toBe(400);
    });

    it('should not create entries for dependencies with 0 split', () => {
      const run = makeRun({ priceMinor: 1000 });
      const manifest = makeManifest({
        owner_account_id: 'alice',
        pricing: {
          model: 'per_run',
          amount_minor: 1000,
          currency: 'USD',
          platform_take_pct: 20,
        },
        dependencies: [{ artifact: 'dep1', version: '1.0', split_pct: 0, required: true }],
      });

      const entries = buildRunLedgerEntries(run, manifest);
      const dep1Entry = entries.find((e) => e.account_id === 'publisher:dep1');

      expect(dep1Entry).toBeUndefined();
    });

    it('should handle dependencies with missing split_pct', () => {
      const run = makeRun({ priceMinor: 1000 });
      const manifest = makeManifest({
        owner_account_id: 'alice',
        pricing: {
          model: 'per_run',
          amount_minor: 1000,
          currency: 'USD',
          platform_take_pct: 20,
        },
        dependencies: [{ artifact: 'dep1', version: '1.0', required: true } as any],
      });

      const entries = buildRunLedgerEntries(run, manifest);

      // Should not throw, split_pct defaults to 0
      const dep1Entry = entries.find((e) => e.account_id === 'publisher:dep1');
      expect(dep1Entry).toBeUndefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Tenant Balance (Prepaid)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('tenant balance', () => {
    it('should debit tenant balance for full run price', () => {
      const run = makeRun({ priceMinor: 250, tenantId: 'acme-corp' });
      const manifest = makeManifest();

      const entries = buildRunLedgerEntries(run, manifest);
      const balanceEntry = entries.find((e) => e.account_id === 'balance:tenant:acme-corp');

      expect(balanceEntry).toBeDefined();
      expect(balanceEntry!.minor).toBe(250);
      expect(balanceEntry!.direction).toBe('debit');
      expect(balanceEntry!.account_type).toBe('liability');
    });

    it('should record zero-amount debit for free/trial runs', () => {
      const run = makeRun({ priceMinor: 0, tenantId: 'acme-corp' });
      const manifest = makeManifest();

      const entries = buildRunLedgerEntries(run, manifest);
      const balanceEntry = entries.find((e) => e.account_id === 'balance:tenant:acme-corp');

      expect(balanceEntry).toBeDefined();
      expect(balanceEntry!.minor).toBe(0);
      expect(balanceEntry!.direction).toBe('debit');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Idempotency Keys
  // ─────────────────────────────────────────────────────────────────────────────
  describe('idempotency keys', () => {
    it('should generate unique idempotency keys for each entry', () => {
      const run = makeRun({ priceMinor: 1000 });
      const manifest = makeManifest({
        dependencies: [{ artifact: 'dep1', version: '1.0', split_pct: 10, required: true }],
      });

      const entries = buildRunLedgerEntries(run, manifest);
      const idempotencyKeys = entries.map((e) => e.idempotency_key);
      const uniqueKeys = new Set(idempotencyKeys);

      expect(uniqueKeys.size).toBe(idempotencyKeys.length);
    });

    it('should include run_id in all idempotency keys', () => {
      const run = makeRun({ runId: 'run_unique_12345', priceMinor: 100 });
      const manifest = makeManifest();

      const entries = buildRunLedgerEntries(run, manifest);

      entries.forEach((entry) => {
        expect(entry.idempotency_key).toContain('run_unique_12345');
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Metadata
  // ─────────────────────────────────────────────────────────────────────────────
  describe('metadata', () => {
    it('should include helperId in all entry metadata', () => {
      const run = makeRun({ helperId: 'my-helper', priceMinor: 100 });
      const manifest = makeManifest();

      const entries = buildRunLedgerEntries(run, manifest);

      entries.forEach((entry) => {
        expect(entry.metadata).toBeDefined();
        expect(entry.metadata!.helperId).toBe('my-helper');
      });
    });

    it('should include dependency artifact in dependency entry metadata', () => {
      const run = makeRun({ priceMinor: 1000 });
      const manifest = makeManifest({
        dependencies: [{ artifact: 'special-dep', version: '1.0', split_pct: 10, required: true }],
      });

      const entries = buildRunLedgerEntries(run, manifest);
      const depEntry = entries.find((e) => e.account_id === 'publisher:special-dep');

      expect(depEntry!.metadata!.dependency).toBe('special-dep');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Currency
  // ─────────────────────────────────────────────────────────────────────────────
  describe('currency handling', () => {
    it('should use run currency for all entries', () => {
      const run = makeRun({ priceMinor: 1000, currency: 'EUR' });
      const manifest = makeManifest();

      const entries = buildRunLedgerEntries(run, manifest);

      entries.forEach((entry) => {
        expect(entry.currency).toBe('EUR');
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Rounding Edge Cases
  // ─────────────────────────────────────────────────────────────────────────────
  describe('rounding and imbalance correction', () => {
    it('should correct for rounding errors via helper owner adjustment', () => {
      // Test case where rounding could cause imbalance
      const run = makeRun({ priceMinor: 33 });
      const manifest = makeManifest({
        owner_account_id: 'alice',
        pricing: {
          model: 'per_run',
          amount_minor: 33,
          currency: 'USD',
          platform_take_pct: 17, // Will result in non-integer: 5.61 -> floor to 5
        },
        dependencies: [
          { artifact: 'dep1', version: '1.0', split_pct: 23, required: true }, // 6.44 -> 6
        ],
      });

      const entries = buildRunLedgerEntries(run, manifest);

      // The function should correct any rounding imbalance
      const debits = entries
        .filter((e) => e.direction === 'debit')
        .reduce((sum, e) => sum + e.minor, 0);
      const credits = entries
        .filter((e) => e.direction === 'credit')
        .reduce((sum, e) => sum + e.minor, 0);

      expect(debits).toBe(credits);
      expect(debits).toBe(33);
    });

    it('should handle very small amounts', () => {
      const run = makeRun({ priceMinor: 1 });
      const manifest = makeManifest({
        pricing: {
          model: 'per_run',
          amount_minor: 1,
          currency: 'USD',
          platform_take_pct: 50,
        },
      });

      const entries = buildRunLedgerEntries(run, manifest);

      const debits = entries
        .filter((e) => e.direction === 'debit')
        .reduce((sum, e) => sum + e.minor, 0);
      const credits = entries
        .filter((e) => e.direction === 'credit')
        .reduce((sum, e) => sum + e.minor, 0);

      expect(debits).toBe(credits);
      expect(debits).toBe(1);
    });

    it('should handle large amounts without overflow', () => {
      const run = makeRun({ priceMinor: 10_000_000 }); // $100,000
      const manifest = makeManifest({
        owner_account_id: 'alice',
        pricing: {
          model: 'per_run',
          amount_minor: 10_000_000,
          currency: 'USD',
          platform_take_pct: 15,
        },
        dependencies: [
          { artifact: 'dep1', version: '1.0', split_pct: 10, required: true },
          { artifact: 'dep2', version: '1.0', split_pct: 5, required: true },
          { artifact: 'dep3', version: '1.0', split_pct: 3, required: true },
        ],
      });

      const entries = buildRunLedgerEntries(run, manifest);

      const debits = entries
        .filter((e) => e.direction === 'debit')
        .reduce((sum, e) => sum + e.minor, 0);
      const credits = entries
        .filter((e) => e.direction === 'credit')
        .reduce((sum, e) => sum + e.minor, 0);

      expect(debits).toBe(credits);
      expect(debits).toBe(10_000_000);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Entry Count Validation
  // ─────────────────────────────────────────────────────────────────────────────
  describe('entry structure', () => {
    it('should always have exactly one debit entry (tenant balance)', () => {
      const run = makeRun({ priceMinor: 1000 });
      const manifest = makeManifest({
        dependencies: [
          { artifact: 'dep1', version: '1.0', split_pct: 10, required: true },
          { artifact: 'dep2', version: '1.0', split_pct: 15, required: true },
        ],
      });

      const entries = buildRunLedgerEntries(run, manifest);
      const debits = entries.filter((e) => e.direction === 'debit');

      expect(debits).toHaveLength(1);
      expect(debits[0]!.account_id).toMatch(/^balance:tenant:/);
    });

    it('should have at least 2 credit entries (platform + owner)', () => {
      const run = makeRun({ priceMinor: 100 });
      const manifest = makeManifest({ dependencies: [] });

      const entries = buildRunLedgerEntries(run, manifest);
      const credits = entries.filter((e) => e.direction === 'credit');

      expect(credits.length).toBeGreaterThanOrEqual(2);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Hosting Cost Postings
  // ─────────────────────────────────────────────────────────────────────────────
  describe('buildHostingCostLedgerEntries', () => {
    it('should build hosting cost entries for platform-hosted helpers', () => {
      const run = makeRun({ platformCostMinor: 50 });
      const manifest = makeManifest({
        host_requirements: { level: 'L2' },
      });

      const entries = buildHostingCostLedgerEntries({
        run,
        manifest,
        ownerTenantId: 'tenant_builder',
      });

      expect(entries).toHaveLength(2);
      const debits = entries
        .filter((e) => e.direction === 'debit')
        .reduce((sum, e) => sum + e.minor, 0);
      const credits = entries
        .filter((e) => e.direction === 'credit')
        .reduce((sum, e) => sum + e.minor, 0);
      expect(debits).toBe(credits);
      expect(debits).toBe(50);

      expect(entries[0]!.account_id).toBe('hosting:tenant:tenant_builder');
      expect(entries[1]!.account_id).toBe('platform_cost_recovery');
    });

    it('should skip hosting cost entries when ownerTenantId is missing', () => {
      const run = makeRun({ platformCostMinor: 50 });
      const manifest = makeManifest({
        host_requirements: { level: 'L2' },
      });

      const entries = buildHostingCostLedgerEntries({
        run,
        manifest,
        ownerTenantId: null,
      });

      expect(entries).toEqual([]);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Refund Reversal
  // ─────────────────────────────────────────────────────────────────────────────
  describe('buildRefundReversalLedgerEntriesFromOriginal', () => {
    it('should flip directions and keep posting balanced', () => {
      const run = makeRun({ priceMinor: 100, platformCostMinor: 50 });
      const manifest = makeManifest({
        host_requirements: { level: 'L2' },
      });

      const original = buildSuccessfulRunLedgerEntries({
        run,
        manifest,
        ownerTenantId: 'tenant_builder',
      });

      const reversed = buildRefundReversalLedgerEntriesFromOriginal({
        runId: run.runId,
        refundId: 'rfnd_test_123',
        reason: 'test',
        originalEntries: original,
      });

      const debits = reversed
        .filter((e) => e.direction === 'debit')
        .reduce((sum, e) => sum + e.minor, 0);
      const credits = reversed
        .filter((e) => e.direction === 'credit')
        .reduce((sum, e) => sum + e.minor, 0);

      expect(debits).toBe(credits);

      const originalByKey = new Map(original.map((e) => [e.idempotency_key, e]));
      for (const entry of reversed) {
        expect(entry.idempotency_key).toContain('refund:rfnd_test_123:');
        const originalKey = (entry.metadata as any)?.originalIdempotencyKey as string | undefined;
        expect(originalKey).toBeDefined();
        const originalEntry = originalByKey.get(originalKey!);
        expect(originalEntry).toBeDefined();
        expect(entry.account_id).toBe(originalEntry!.account_id);
        expect(entry.minor).toBe(originalEntry!.minor);
        expect(entry.direction).toBe(originalEntry!.direction === 'debit' ? 'credit' : 'debit');
      }
    });
  });
});
