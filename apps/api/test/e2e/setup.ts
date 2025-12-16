/**
 * E2E Test Setup
 *
 * This module provides utilities for running end-to-end tests that exercise
 * the full run lifecycle: API → Temporal → Host Agent → Receipt → Ledger.
 *
 * Prerequisites:
 * - Docker (for Testcontainers)
 * - Running Temporal dev server OR Testcontainers Temporal
 *
 * Usage:
 *   pnpm --filter @ac/api test:e2e
 */

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { randomUUID } from 'node:crypto';

import { AppModule } from '../../src/modules/app.module';
import type { AppControlDatabase } from '../../src/database';
import { CONTROL_DB_KYSELY } from '../../src/database';

export interface TestContext {
  app: INestApplication;
  db: Kysely<AppControlDatabase>;
  baseUrl: string;
  authToken: string;
}

export interface TestTenant {
  tenant_id: string;
  name: string;
}

export interface TestHelper {
  helper_id: string;
  version: string;
  manifest: Record<string, unknown>;
}

export interface TestInstall {
  install_id: string;
  tenant_id: string;
  helper_id: string;
  surface: string;
}

/**
 * Create a fully configured test application.
 *
 * This sets up:
 * - NestJS app with all modules
 * - Validation pipes
 * - Test database connection
 */
export async function createTestApp(): Promise<TestContext> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication();

  // Apply same pipes as production
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.init();

  const db = moduleFixture.get<Kysely<AppControlDatabase>>(CONTROL_DB_KYSELY);

  // Get a test auth token (in real tests, this would come from Clerk test mode)
  const authToken = process.env.E2E_AUTH_TOKEN || 'test-auth-token';

  return {
    app,
    db,
    baseUrl: `http://localhost:${process.env.PORT || 4000}`,
    authToken,
  };
}

/**
 * Create a test tenant with a unique ID.
 */
export async function createTestTenant(ctx: TestContext): Promise<TestTenant> {
  const tenantId = `test-tenant-${randomUUID().slice(0, 8)}`;

  await ctx.db
    .withSchema('app_control')
    .insertInto('tenants')
    .values({
      tenant_id: tenantId,
      name: `Test Tenant ${tenantId}`,
      created_at: new Date(),
      updated_at: new Date(),
    })
    .execute();

  return { tenant_id: tenantId, name: `Test Tenant ${tenantId}` };
}

/**
 * Create a test helper with a minimal manifest.
 */
export async function createTestHelper(
  ctx: TestContext,
  overrides: Partial<TestHelper> = {},
): Promise<TestHelper> {
  const helperId = overrides.helper_id || `test-helper-${randomUUID().slice(0, 8)}`;
  const version = overrides.version || '1.0.0';

  const manifest = {
    schema: 'ac.manifest.v1',
    name: helperId,
    version,
    description: 'E2E test helper',
    surfaces: ['api', 'console'],
    owner_account_id: 'test-owner',
    inputs: [
      {
        name: 'message',
        type: 'string',
        required: true,
      },
    ],
    outputs: [
      {
        name: 'result',
        type: 'string',
      },
    ],
    pricing: {
      model: 'per_run',
      amount_minor: 100,
      currency: 'USD',
      platform_take_pct: 20,
    },
    permissions: {
      network: {
        allow_domains: ['httpbin.org'],
      },
    },
    dependencies: [],
    host_requirements: { level: 'L1' },
    ...overrides.manifest,
  };

  // Insert helper
  await ctx.db
    .withSchema('app_control')
    .insertInto('helpers')
    .values({
      helper_id: helperId,
      created_at: new Date(),
      updated_at: new Date(),
    })
    .execute();

  // Insert helper version
  await ctx.db
    .withSchema('app_control')
    .insertInto('helper_versions')
    .values({
      helper_id: helperId,
      version,
      manifest: JSON.stringify(manifest),
      created_at: new Date(),
    })
    .execute();

  return { helper_id: helperId, version, manifest };
}

/**
 * Create a test install linking tenant to helper.
 */
export async function createTestInstall(
  ctx: TestContext,
  tenant: TestTenant,
  helper: TestHelper,
  surface: string = 'api',
): Promise<TestInstall> {
  const installId = `inst-${randomUUID().slice(0, 8)}`;

  await ctx.db
    .withSchema('app_control')
    .insertInto('installs')
    .values({
      install_id: installId,
      tenant_id: tenant.tenant_id,
      helper_id: helper.helper_id,
      surface,
      install_pricing: JSON.stringify({ mode: 'paid', currency: 'USD' }),
      created_at: new Date(),
      updated_at: new Date(),
    })
    .execute();

  return {
    install_id: installId,
    tenant_id: tenant.tenant_id,
    helper_id: helper.helper_id,
    surface,
  };
}

/**
 * Wait for a run to reach a terminal status.
 *
 * @param ctx Test context
 * @param runId Run ID to poll
 * @param terminalStatuses Statuses to wait for
 * @param timeoutMs Maximum time to wait
 */
export async function waitForRunStatus(
  ctx: TestContext,
  runId: string,
  terminalStatuses: string[],
  timeoutMs: number = 30000,
): Promise<{ status: string; outputs?: Record<string, unknown> }> {
  const startTime = Date.now();
  const pollIntervalMs = 500;

  while (Date.now() - startTime < timeoutMs) {
    const run = await ctx.db
      .withSchema('app_control')
      .selectFrom('runs')
      .select(['status', 'outputs'])
      .where('run_id', '=', runId)
      .executeTakeFirst();

    if (!run) {
      throw new Error(`Run ${runId} not found`);
    }

    if (terminalStatuses.includes(run.status)) {
      return {
        status: run.status,
        outputs: run.outputs as Record<string, unknown> | undefined,
      };
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error(`Run ${runId} did not reach terminal status within ${timeoutMs}ms`);
}

/**
 * Get ledger entries for a specific run.
 */
export async function getLedgerEntriesForRun(
  ctx: TestContext,
  runId: string,
): Promise<Array<{ direction: string; minor: number; account_id: string }>> {
  // Note: This requires a separate ledger DB connection
  // For now, return empty array - implement when LedgerDbService is injectable
  console.warn('getLedgerEntriesForRun: Not yet implemented - requires ledger DB access');
  return [];
}

/**
 * Clean up test data after tests complete.
 */
export async function cleanupTestData(
  ctx: TestContext,
  tenantId: string,
): Promise<void> {
  // Delete in reverse order of foreign key dependencies
  await ctx.db
    .withSchema('app_control')
    .deleteFrom('run_events')
    .where(
      'run_id',
      'in',
      ctx.db
        .withSchema('app_control')
        .selectFrom('runs')
        .select('run_id')
        .where('tenant_id', '=', tenantId),
    )
    .execute();

  await ctx.db
    .withSchema('app_control')
    .deleteFrom('runs')
    .where('tenant_id', '=', tenantId)
    .execute();

  await ctx.db
    .withSchema('app_control')
    .deleteFrom('installs')
    .where('tenant_id', '=', tenantId)
    .execute();

  await ctx.db
    .withSchema('app_control')
    .deleteFrom('tenants')
    .where('tenant_id', '=', tenantId)
    .execute();
}






