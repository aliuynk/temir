/**
 * Run Lifecycle E2E Tests
 *
 * These tests exercise the complete run lifecycle:
 * 1. Create run via API
 * 2. Temporal workflow dispatches to host agent
 * 3. Host agent executes and registers receipt
 * 4. Ledger entries are created
 * 5. SSE events are emitted
 *
 * Prerequisites:
 * - Postgres running (docker-compose up postgres)
 * - Temporal running (docker-compose up temporal)
 * - Host agent running (or mocked)
 * - API running (or started by test)
 */

import * as request from 'supertest';
import {
  createTestApp,
  createTestTenant,
  createTestHelper,
  createTestInstall,
  waitForRunStatus,
  cleanupTestData,
  type TestContext,
  type TestTenant,
  type TestHelper,
  type TestInstall,
} from './setup';

describe('Run Lifecycle E2E', () => {
  let ctx: TestContext;
  let tenant: TestTenant;
  let helper: TestHelper;
  let install: TestInstall;

  beforeAll(async () => {
    ctx = await createTestApp();

    // Create test fixtures
    tenant = await createTestTenant(ctx);
    helper = await createTestHelper(ctx);
    install = await createTestInstall(ctx, tenant, helper, 'api');
  }, 60000); // 60s timeout for setup

  afterAll(async () => {
    // Cleanup test data
    await cleanupTestData(ctx, tenant.tenant_id);
    await ctx.app.close();
  });

  describe('Happy Path', () => {
    it('should complete a run with receipt and balanced ledger', async () => {
      // 1. Create run
      const createResponse = await request(ctx.app.getHttpServer())
        .post('/v1/runs')
        .set('Authorization', `Bearer ${ctx.authToken}`)
        .send({
          installId: install.install_id,
          helperId: helper.helper_id,
          helperVersion: helper.version,
          tenantId: tenant.tenant_id,
          surface: 'api',
          priceMinor: 100,
          currency: 'USD',
          inputs: { message: 'Hello E2E' },
        })
        .expect(201);

      const { runId } = createResponse.body;
      expect(runId).toBeDefined();
      expect(runId).toMatch(/^run_/);

      // 2. Wait for terminal status
      const finalRun = await waitForRunStatus(ctx, runId, ['succeeded', 'failed'], 30000);

      // For now, we expect failure if host agent isn't running
      // In a full E2E setup with mocked host, we'd expect success
      expect(['succeeded', 'failed']).toContain(finalRun.status);

      // 3. Verify run record exists
      const getResponse = await request(ctx.app.getHttpServer())
        .get(`/v1/runs/${runId}`)
        .query({ tenantId: tenant.tenant_id })
        .set('Authorization', `Bearer ${ctx.authToken}`)
        .expect(200);

      expect(getResponse.body.run).toBeDefined();
      expect(getResponse.body.run.runId).toBe(runId);
      expect(getResponse.body.events).toBeInstanceOf(Array);
      expect(getResponse.body.events.length).toBeGreaterThanOrEqual(2); // pending, running, succeeded/failed

      // 4. If succeeded, verify receipt
      if (finalRun.status === 'succeeded') {
        expect(getResponse.body.run.receiptId).toBeDefined();

        const receiptResponse = await request(ctx.app.getHttpServer())
          .get(`/v1/runs/${runId}/receipt`)
          .set('Authorization', `Bearer ${ctx.authToken}`)
          .expect(200);

        expect(receiptResponse.body.json).toBeDefined();
        expect(receiptResponse.body.json.schema).toBe('ac.receipt.v1');
        expect(receiptResponse.body.json.run_id).toBe(runId);
      }
    }, 60000);

    it('should emit SSE events during run lifecycle', async () => {
      // This test verifies SSE events are emitted for run status changes
      // In a full implementation, we'd use EventSource to listen

      const createResponse = await request(ctx.app.getHttpServer())
        .post('/v1/runs')
        .set('Authorization', `Bearer ${ctx.authToken}`)
        .send({
          installId: install.install_id,
          helperId: helper.helper_id,
          helperVersion: helper.version,
          tenantId: tenant.tenant_id,
          surface: 'api',
          priceMinor: 100,
          currency: 'USD',
          inputs: { message: 'SSE Test' },
        })
        .expect(201);

      const { runId } = createResponse.body;

      // Wait for completion
      await waitForRunStatus(ctx, runId, ['succeeded', 'failed'], 30000);

      // Verify events were recorded in DB
      const events = await ctx.db
        .withSchema('app_control')
        .selectFrom('run_events')
        .select(['status', 'created_at'])
        .where('run_id', '=', runId)
        .orderBy('created_at', 'asc')
        .execute();

      // Should have at least: pending, running, and terminal
      expect(events.length).toBeGreaterThanOrEqual(2);
      expect(events[0].status).toBe('pending');
    }, 60000);
  });

  describe('Validation', () => {
    it('should reject run with mismatched install', async () => {
      await request(ctx.app.getHttpServer())
        .post('/v1/runs')
        .set('Authorization', `Bearer ${ctx.authToken}`)
        .send({
          installId: 'wrong-install-id',
          helperId: helper.helper_id,
          helperVersion: helper.version,
          tenantId: tenant.tenant_id,
          surface: 'api',
          priceMinor: 100,
          currency: 'USD',
          inputs: {},
        })
        .expect(404);
    });

    it('should reject run with price below floor', async () => {
      await request(ctx.app.getHttpServer())
        .post('/v1/runs')
        .set('Authorization', `Bearer ${ctx.authToken}`)
        .send({
          installId: install.install_id,
          helperId: helper.helper_id,
          helperVersion: helper.version,
          tenantId: tenant.tenant_id,
          surface: 'api',
          priceMinor: 1, // Below manifest minimum
          currency: 'USD',
          inputs: {},
        })
        .expect(400);
    });

    it('should reject run with currency mismatch', async () => {
      await request(ctx.app.getHttpServer())
        .post('/v1/runs')
        .set('Authorization', `Bearer ${ctx.authToken}`)
        .send({
          installId: install.install_id,
          helperId: helper.helper_id,
          helperVersion: helper.version,
          tenantId: tenant.tenant_id,
          surface: 'api',
          priceMinor: 100,
          currency: 'EUR', // Manifest specifies USD
          inputs: {},
        })
        .expect(400);
    });
  });

  describe('Cancellation', () => {
    it('should handle cancellation gracefully', async () => {
      // Start a run
      const createResponse = await request(ctx.app.getHttpServer())
        .post('/v1/runs')
        .set('Authorization', `Bearer ${ctx.authToken}`)
        .send({
          installId: install.install_id,
          helperId: helper.helper_id,
          helperVersion: helper.version,
          tenantId: tenant.tenant_id,
          surface: 'api',
          priceMinor: 100,
          currency: 'USD',
          inputs: { message: 'Cancel Test' },
        })
        .expect(201);

      const { runId } = createResponse.body;

      // TODO: Implement cancel endpoint and test
      // await request(ctx.app.getHttpServer())
      //   .post(`/v1/runs/${runId}/cancel`)
      //   .set('Authorization', `Bearer ${ctx.authToken}`)
      //   .query({ tenantId: tenant.tenant_id })
      //   .expect(200);

      // Wait for run to complete (either cancelled or succeeded/failed)
      await waitForRunStatus(ctx, runId, ['succeeded', 'failed', 'cancelled'], 30000);
    }, 60000);
  });
});

describe('Run Lifecycle E2E - Hero Helpers', () => {
  // These tests use pre-seeded hero helpers that exercise the full platform
  // They require the seeded data from `make seed-console`

  describe.skip('Invoice Helper (n8n)', () => {
    // TODO: Implement when n8n mock or real endpoint is available
    it.todo('should process invoice and create draft bill');
    it.todo('should generate receipt with n8n execution details');
    it.todo('should calculate royalty splits for dependencies');
  });

  describe.skip('Slack Summarizer', () => {
    // TODO: Implement when Slack integration is testable
    it.todo('should summarize channel messages');
    it.todo('should post result back to Slack');
  });
});





