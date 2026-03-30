import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import type { HelperManifest } from '@temir/schemas';
import type { Kysely, Transaction } from 'kysely';

import type { AppControlDatabase } from '../../database';
import { CONTROL_DB_KYSELY } from '../../database';
import { LedgerService } from '../ledger/ledger.service';
import { TenantBalanceService } from '../ledger/tenant-balance.service';
import { ApiMetricsService } from '../metrics/metrics.service';
import { PolicyService } from '../policy/policy.service';
import { ReceiptService } from '../receipt/receipt.service';
import type { TenantContextPayload } from '../tenant';
import { RunStatus } from './domain/run-status';
import type { Run } from './domain/run.entity';
import type { CreateRunDto } from './dto/create-run.dto';
import { RunSource, RunSurface } from './dto/create-run.dto';
import { DispatchRouterService } from '../host-controller/dispatch-router.service';
import { HelpersRepository } from './repositories/helpers.repository';
import { InstallsRepository } from './repositories/installs.repository';
import { RunsRepository } from './repositories/runs.repository';
import { RunEventsEmitter } from './run-events.emitter';
import { RunTokenService } from './run-token.service';
import { RunsService } from './runs.service';
import { TemporalClient } from './temporal.client';

describe('RunsService', () => {
  let service: RunsService;
  let policyService: PolicyService;
  let installsRepository: InstallsRepository;
  let helpersRepository: HelpersRepository;
  let runsRepository: RunsRepository;
  let receiptsService: ReceiptService;
  let ledgerService: LedgerService;
  let tenantBalanceService: TenantBalanceService;
  let temporalClient: TemporalClient;
  let runTokenService: RunTokenService;
  let eventsEmitter: RunEventsEmitter;
  let mockControlDb: jest.Mocked<Kysely<AppControlDatabase>>;

  // ─────────────────────────────────────────────────────────────────────────────
  // Test Fixtures
  // ─────────────────────────────────────────────────────────────────────────────
  const mockManifest = {
    schema: 'temir.manifest.v1',
    name: 'test-helper',
    version: '1.0.0',
    description: 'Test helper for unit tests',
    categories: [],
    surfaces: ['api', 'slack'],
    owner_account_id: 'test-owner',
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
  } as unknown as HelperManifest;

  const mockInstall = {
    install_id: 'install_test_123',
    tenant_id: 'tenant_abc',
    helper_id: 'test-helper',
    surface: RunSurface.Api,
    install_pricing: { mode: 'paid', currency: 'USD' },
    trial_runs_used: 0,
    trial_credits_used_minor: 0,
    created_at: new Date(),
  };

  const mockHelperVersion = {
    helperId: 'test-helper',
    version: '1.0.0',
    manifest: mockManifest,
  };

  const mockRunToken = {
    token: 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9...',
    claims: {
      sub: 'run_test_123',
      helper_id: 'test-helper',
      version: '1.0.0',
      install_id: 'install_test_123',
      tenant_id: 'tenant_abc',
      surface: 'api',
      max_budget_minor: 100,
      currency: 'USD',
      max_duration_ms: 60000,
    },
  };

  const mockRun: Run = {
    runId: 'run_test_123',
    tenantId: 'tenant_abc',
    installId: 'install_test_123',
    helperId: 'test-helper',
    helperVersion: '1.0.0',
    surface: 'api',
    status: RunStatus.Pending,
    priceMinor: 100,
    currency: 'USD',
    integrationKeyId: null,
    inputs: { query: 'test' },
    outputs: {},
    policySnapshot: {},
    platformCostMinor: 0,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
    receiptId: null,
    hostId: null,
    parentRunId: null,
    runGroupId: null,
    runDepth: 0,
    error: null,
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // Mock Transaction Helper
  // ─────────────────────────────────────────────────────────────────────────────
  const createMockTransaction = () => {
    const mockTx = {} as Transaction<AppControlDatabase>;
    return {
      execute: jest
        .fn()
        .mockImplementation(
          async (fn: (tx: Transaction<AppControlDatabase>) => Promise<unknown>) => {
            return fn(mockTx);
          },
        ),
    };
  };

  beforeEach(async () => {
    process.env.TENANT_BALANCE_ENFORCEMENT_ENABLED = 'false';
    jest.clearAllMocks();

    // Create mock transaction
    const mockTransaction = createMockTransaction();

    // Create mock Kysely instance
    mockControlDb = {
      transaction: jest.fn().mockReturnValue(mockTransaction),
    } as unknown as jest.Mocked<Kysely<AppControlDatabase>>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RunsService,
        {
          provide: PolicyService,
          useValue: {
            isBillingEnabled: jest.fn().mockReturnValue(true),
            computeRunPricing: jest.fn().mockReturnValue({
              mode: 'paid',
              chargedPriceMinor: 100,
              listPriceMinor: 100,
              enforcedMinMinor: 0,
              trialApplied: false,
              trialDeltas: { runsDelta: 0, creditsDeltaMinor: 0 },
            }),
          },
        },
        {
          provide: InstallsRepository,
          useValue: {
            findById: jest.fn().mockResolvedValue(mockInstall),
            incrementTrialUsage: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: HelpersRepository,
          useValue: {
            findVersionAccessibleOrThrow: jest.fn().mockResolvedValue(mockHelperVersion),
            findVersionOrThrow: jest.fn().mockResolvedValue(mockHelperVersion),
            findOwnerTenantId: jest.fn().mockResolvedValue('builder_tenant'),
          },
        },
        {
          provide: RunsRepository,
          useValue: {
            create: jest.fn().mockResolvedValue(mockRun),
            findById: jest.fn().mockResolvedValue(mockRun),
            updateStatus: jest.fn().mockResolvedValue(mockRun),
            appendEvent: jest.fn().mockResolvedValue(undefined),
            listEvents: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: ReceiptService,
          useValue: {
            getByRunId: jest.fn().mockResolvedValue(null),
          },
        },
        {
          provide: LedgerService,
          useValue: {
            recordPosting: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: TenantBalanceService,
          useValue: {
            getBalanceMinor: jest.fn().mockResolvedValue(1_000_000),
          },
        },
        {
          provide: CONTROL_DB_KYSELY,
          useValue: mockControlDb,
        },
        {
          provide: TemporalClient,
          useValue: {
            startRunWorkflow: jest.fn().mockResolvedValue(undefined),
            signalCancelRun: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: RunTokenService,
          useValue: {
            mintToken: jest.fn().mockResolvedValue(mockRunToken),
          },
        },
        {
          provide: RunEventsEmitter,
          useValue: {
            emit: jest.fn(),
          },
        },
        {
          provide: DispatchRouterService,
          useValue: {
            route: jest.fn().mockResolvedValue({
              executionLevel: 'L1',
              builderTenantId: 'builder_tenant',
              target: {
                type: 'external_webhook',
                url: 'http://example.com/webhook',
                timeoutMs: 30000,
              },
              timeoutMs: 30000,
            }),
          },
        },
        {
          provide: ApiMetricsService,
          useValue: {
            recordRunTransition: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<RunsService>(RunsService);
    policyService = module.get<PolicyService>(PolicyService);
    installsRepository = module.get<InstallsRepository>(InstallsRepository);
    helpersRepository = module.get<HelpersRepository>(HelpersRepository);
    runsRepository = module.get<RunsRepository>(RunsRepository);
    receiptsService = module.get<ReceiptService>(ReceiptService);
    ledgerService = module.get<LedgerService>(LedgerService);
    tenantBalanceService = module.get<TenantBalanceService>(TenantBalanceService);
    temporalClient = module.get<TemporalClient>(TemporalClient);
    runTokenService = module.get<RunTokenService>(RunTokenService);
    eventsEmitter = module.get<RunEventsEmitter>(RunEventsEmitter);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // createRun
  // ─────────────────────────────────────────────────────────────────────────────
  describe('createRun', () => {
    const validDto: CreateRunDto = {
      tenantId: 'tenant_abc',
      installId: 'install_test_123',
      helperId: 'test-helper',
      helperVersion: '1.0.0',
      source: RunSource.N8N,
      surface: RunSurface.Api,
      priceMinor: 100,
      currency: 'USD',
      inputs: { query: 'test' },
    };

    it('should create a run successfully', async () => {
      const result = await service.createRun(validDto);

      expect(result).toBeDefined();
      expect(result.runId).toBe('run_test_123');
      expect(result.status).toBe(RunStatus.Pending);
      expect(result.priceMinor).toBe(100);
    });

    it('should resolve helper version through tenant-aware access checks', async () => {
      await service.createRun(validDto);

      expect(helpersRepository.findVersionAccessibleOrThrow).toHaveBeenCalledWith(
        'test-helper',
        '1.0.0',
        'tenant_abc',
      );
    });

    it('should verify install belongs to helper', async () => {
      jest.spyOn(installsRepository, 'findById').mockResolvedValue({
        ...mockInstall,
        helper_id: 'different-helper',
      });

      await expect(service.createRun(validDto)).rejects.toThrow(NotFoundException);
    });

    it('should enforce price floor from policy', async () => {
      jest.spyOn(policyService, 'computeRunPricing').mockReturnValue({
        mode: 'paid',
        chargedPriceMinor: 150,
        listPriceMinor: 100,
        enforcedMinMinor: 150,
        trialApplied: false,
        trialDeltas: { runsDelta: 0, creditsDeltaMinor: 0 },
      });

      const lowPriceDto = { ...validDto, priceMinor: 100 };

      await expect(service.createRun(lowPriceDto)).rejects.toThrow(BadRequestException);
      await expect(service.createRun(lowPriceDto)).rejects.toThrow(/Price floor violation/);
    });

    it('should enforce tenant balance when enabled and price > balance', async () => {
      process.env.TENANT_BALANCE_ENFORCEMENT_ENABLED = 'true';
      jest.spyOn(tenantBalanceService, 'getBalanceMinor').mockResolvedValue(50);

      await expect(service.createRun(validDto)).rejects.toThrow(BadRequestException);
      expect(tenantBalanceService.getBalanceMinor).toHaveBeenCalledWith('tenant_abc');
    });

    it('should allow run when balance covers charge under enforcement', async () => {
      process.env.TENANT_BALANCE_ENFORCEMENT_ENABLED = 'true';
      jest.spyOn(tenantBalanceService, 'getBalanceMinor').mockResolvedValue(200);

      const result = await service.createRun(validDto);

      expect(result.runId).toBeDefined();
      expect(tenantBalanceService.getBalanceMinor).toHaveBeenCalledWith('tenant_abc');
    });

    it('should skip balance check for zero-priced runs (trial/free)', async () => {
      process.env.TENANT_BALANCE_ENFORCEMENT_ENABLED = 'true';
      jest.spyOn(policyService, 'computeRunPricing').mockReturnValue({
        mode: 'trial',
        chargedPriceMinor: 0,
        listPriceMinor: 100,
        enforcedMinMinor: 0,
        trialApplied: true,
        trialDeltas: { runsDelta: 1, creditsDeltaMinor: 100 },
      });

      await service.createRun({ ...validDto, priceMinor: 0 });

      expect(tenantBalanceService.getBalanceMinor).not.toHaveBeenCalled();
    });

    it('should mint run token with correct parameters', async () => {
      await service.createRun(validDto);

      expect(runTokenService.mintToken).toHaveBeenCalledWith(
        expect.objectContaining({
          helperId: 'test-helper',
          helperVersion: '1.0.0',
          installId: 'install_test_123',
          tenantId: 'tenant_abc',
          surface: 'api',
          currency: 'USD',
          priceMinor: 100,
        }),
      );
    });

    it('should create run record in transaction', async () => {
      await service.createRun(validDto);

      expect(mockControlDb.transaction).toHaveBeenCalled();
      expect(runsRepository.create).toHaveBeenCalled();
      expect(runsRepository.appendEvent).toHaveBeenCalledWith(
        expect.any(String),
        RunStatus.Pending,
        expect.any(Object),
        expect.any(Object),
      );
    });

    it('should dispatch workflow to Temporal', async () => {
      await service.createRun(validDto);

      expect(temporalClient.startRunWorkflow).toHaveBeenCalledWith(
        expect.objectContaining({
          installId: 'install_test_123',
          helperId: 'test-helper',
          helperVersion: '1.0.0',
          tenantId: 'tenant_abc',
          surface: 'api',
          priceMinor: 100,
          currency: 'USD',
          source: RunSource.N8N,
          inputs: { query: 'test' },
          runToken: mockRunToken.token,
        }),
      );
    });

    it('should forward normalized adapter config to the workflow when manifest declares one', async () => {
      jest.spyOn(helpersRepository, 'findVersionAccessibleOrThrow').mockResolvedValueOnce({
        ...mockHelperVersion,
        status: 'published',
        ownerTenantId: 'builder_tenant',
        helperStatus: 'active',
        helperVisibility: 'public',
        manifest: {
          ...mockManifest,
          adapter: {
            type: 'streaming',
            endpoint: 'https://api.example.com/v1/chat/completions',
            provider: 'openai',
            model_id: 'gpt-4o',
            timeout_ms: 45000,
            input_mapping: {
              messages: 'prompt',
            },
            output_mapping: {
              text: '$.choices.0.message.content',
            },
            retry_policy: {
              max_retries: 3,
              backoff_ms: 2000,
            },
            auth: {
              type: 'api_key',
              env_var: 'OPENAI_API_KEY',
              header: 'Authorization',
              prefix: 'Bearer',
            },
          },
        } as unknown as HelperManifest,
      });

      await service.createRun(validDto);

      expect(temporalClient.startRunWorkflow).toHaveBeenCalledWith(
        expect.objectContaining({
          adapterConfig: expect.objectContaining({
            type: 'streaming',
            endpoint: 'https://api.example.com/v1/chat/completions',
            provider: 'openai',
            modelId: 'gpt-4o',
            timeoutMs: 45000,
            inputMapping: {
              messages: 'prompt',
            },
            outputMapping: {
              text: '$.choices.0.message.content',
            },
            retryPolicy: {
              maxRetries: 3,
              backoffMs: 2000,
            },
            auth: {
              type: 'api_key',
              env_var: 'OPENAI_API_KEY',
              header: 'Authorization',
              prefix: 'Bearer',
            },
          }),
        }),
      );
    });

    it('should emit SSE event for pending status', async () => {
      await service.createRun(validDto);

      expect(eventsEmitter.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          runId: 'run_test_123',
          status: RunStatus.Pending,
          tenantId: 'tenant_abc',
        }),
      );
    });

    it('should handle Temporal dispatch failure', async () => {
      jest
        .spyOn(temporalClient, 'startRunWorkflow')
        .mockRejectedValue(new Error('Temporal unavailable'));

      await expect(service.createRun(validDto)).rejects.toThrow('Temporal unavailable');

      // Should emit failure event
      expect(eventsEmitter.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          status: RunStatus.Failed,
          error: expect.objectContaining({
            reason: 'temporal_dispatch_failed',
          }),
        }),
      );
    });

    it('should reject surface mismatch', async () => {
      jest.spyOn(installsRepository, 'findById').mockResolvedValue({
        ...mockInstall,
        surface: RunSurface.Slack,
      });

      const apiDto = { ...validDto, surface: RunSurface.Api };

      await expect(service.createRun(apiDto)).rejects.toThrow(BadRequestException);
      await expect(service.createRun(apiDto)).rejects.toThrow(/Surface mismatch/);
    });

    it('should increment trial usage when trial is applied', async () => {
      jest.spyOn(policyService, 'computeRunPricing').mockReturnValue({
        mode: 'trial',
        chargedPriceMinor: 0,
        listPriceMinor: 100,
        enforcedMinMinor: 0,
        trialApplied: true,
        trialDeltas: { runsDelta: 1, creditsDeltaMinor: 100 },
      });

      await service.createRun({ ...validDto, priceMinor: 0 });

      expect(installsRepository.incrementTrialUsage).toHaveBeenCalledWith(
        'install_test_123',
        { runs: 1, creditsMinor: 100 },
        expect.any(Object),
      );
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // getRun
  // ─────────────────────────────────────────────────────────────────────────────
  describe('getRun', () => {
    it('should return run with events', async () => {
      jest.spyOn(runsRepository, 'listEvents').mockResolvedValue([
        {
          eventId: 'event_1',
          runId: 'run_test_123',
          status: RunStatus.Pending,
          detail: {},
          createdAt: new Date('2024-01-01T00:00:00Z'),
        },
      ]);

      const result = await service.getRun('run_test_123');

      expect(result.run.runId).toBe('run_test_123');
      expect(result.events).toHaveLength(1);
      expect(result.events[0]!.status).toBe(RunStatus.Pending);
    });

    it('should throw NotFoundException when run does not exist', async () => {
      jest.spyOn(runsRepository, 'findById').mockResolvedValue(null);

      await expect(service.getRun('nonexistent')).rejects.toThrow(NotFoundException);
    });

    it('should return receipt when available', async () => {
      const completedRun = { ...mockRun, status: RunStatus.Succeeded, receiptId: 'receipt_123' };
      jest.spyOn(runsRepository, 'findById').mockResolvedValue(completedRun);
      jest.spyOn(receiptsService, 'getByRunId').mockResolvedValue({
        receiptId: 'receipt_123',
        runId: 'run_test_123',
        hostId: 'host_local',
        createdAt: new Date(),
        json: { schema: 'temir.receipt.v1' },
        pdfUrl: null,
        signatureAlg: 'EdDSA',
        signatureKid: 'key_123',
        signatureJws: 'mock_jws',
      } as any);

      const result = await service.getRun('run_test_123');

      expect(result.receipt).toBeDefined();
      expect(result.receipt!.receiptId).toBe('receipt_123');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // requestCancelRun
  // ─────────────────────────────────────────────────────────────────────────────
  describe('requestCancelRun', () => {
    const ctx: TenantContextPayload = {
      tenantId: 'tenant_abc',
      userId: 'user_123',
      role: 'member',
      memberships: [],
    };

    it('should allow cancellation when awaiting interaction', async () => {
      jest.spyOn(runsRepository, 'findById').mockResolvedValue({
        ...mockRun,
        status: RunStatus.AwaitingInteraction,
      });

      const result = await service.requestCancelRun('run_test_123', 'user_abort', ctx);

      expect(result).toEqual({
        runId: 'run_test_123',
        status: RunStatus.AwaitingInteraction,
        cancelRequested: true,
      });
      expect(temporalClient.signalCancelRun).toHaveBeenCalledWith('run_test_123');
    });

    it('should allow cancellation when awaiting sub-agent', async () => {
      jest.spyOn(runsRepository, 'findById').mockResolvedValue({
        ...mockRun,
        status: RunStatus.AwaitingSubAgent,
      });

      const result = await service.requestCancelRun('run_test_123', undefined, ctx);

      expect(result.cancelRequested).toBe(true);
      expect(temporalClient.signalCancelRun).toHaveBeenCalledWith('run_test_123');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // transitionStatus
  // ─────────────────────────────────────────────────────────────────────────────
  describe('transitionStatus', () => {
    it('should transition to running status', async () => {
      const runningRun = { ...mockRun, status: RunStatus.Running };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(runningRun);

      const result = await service.transitionStatus({
        runId: 'run_test_123',
        status: RunStatus.Running,
      });

      expect(result.status).toBe(RunStatus.Running);
      expect(eventsEmitter.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          runId: 'run_test_123',
          status: RunStatus.Running,
        }),
      );
    });

    it('should transition to succeeded and record ledger', async () => {
      const succeededRun = {
        ...mockRun,
        status: RunStatus.Succeeded,
        outputs: { result: 'success' },
      };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(succeededRun);

      await service.transitionStatus({
        runId: 'run_test_123',
        status: RunStatus.Succeeded,
        outputs: { result: 'success' },
      });

      expect(ledgerService.recordPosting).toHaveBeenCalled();
      expect(eventsEmitter.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          status: RunStatus.Succeeded,
          outputs: { result: 'success' },
        }),
      );
    });

    it('should skip run ledger posting when billing is disabled', async () => {
      (policyService.isBillingEnabled as jest.Mock).mockReturnValue(false);
      const succeededRun = {
        ...mockRun,
        status: RunStatus.Succeeded,
        platformCostMinor: 40,
      };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(succeededRun);

      await service.transitionStatus({
        runId: 'run_test_123',
        status: RunStatus.Succeeded,
        outputs: { result: 'success' },
        platformCostMinor: 40,
      });

      expect(ledgerService.recordPosting).not.toHaveBeenCalled();
      expect(helpersRepository.findVersionOrThrow).not.toHaveBeenCalled();
      expect(helpersRepository.findOwnerTenantId).not.toHaveBeenCalled();
    });

    it('should record hosting cost debits when platformCostMinor is set', async () => {
      // Hosting costs apply only to platform-hosted execution (L2/L3).
      (helpersRepository.findVersionOrThrow as jest.Mock).mockResolvedValue({
        ...mockHelperVersion,
        manifest: {
          ...mockManifest,
          host_requirements: { level: 'L2', profile: 'container_small' },
        } as unknown as HelperManifest,
      });

      const succeededRun = {
        ...mockRun,
        status: RunStatus.Succeeded,
        platformCostMinor: 40,
      };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(succeededRun);

      await service.transitionStatus({
        runId: 'run_test_123',
        status: RunStatus.Succeeded,
        outputs: { result: 'success' },
        platformCostMinor: 40,
      });

      expect(ledgerService.recordPosting).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            account_id: 'hosting:tenant:builder_tenant',
            direction: 'debit',
            minor: 40,
          }),
          expect.objectContaining({
            account_id: 'platform_cost_recovery',
            direction: 'credit',
            minor: 40,
          }),
        ]),
      );
    });

    it('should debit tenant balance account in ledger postings', async () => {
      const succeededRun = {
        ...mockRun,
        status: RunStatus.Succeeded,
        outputs: { result: 'success' },
      };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(succeededRun);

      await service.transitionStatus({
        runId: 'run_test_123',
        status: RunStatus.Succeeded,
        outputs: { result: 'success' },
      });

      expect(ledgerService.recordPosting).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            account_id: 'balance:tenant:tenant_abc',
            account_type: 'liability',
            direction: 'debit',
            minor: 100,
          }),
        ]),
      );
    });

    it('should transition to failed with error details', async () => {
      const failedRun = {
        ...mockRun,
        status: RunStatus.Failed,
        error: { reason: 'host_error', message: 'Connection refused' },
      };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(failedRun);

      await service.transitionStatus({
        runId: 'run_test_123',
        status: RunStatus.Failed,
        error: { reason: 'host_error', message: 'Connection refused' },
      });

      // Ledger should NOT be recorded for failed runs
      expect(ledgerService.recordPosting).not.toHaveBeenCalled();
      expect(eventsEmitter.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          status: RunStatus.Failed,
          error: { reason: 'host_error', message: 'Connection refused' },
        }),
      );
    });

    it('should not record ledger for non-succeeded statuses', async () => {
      const cancelledRun = { ...mockRun, status: RunStatus.Cancelled };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(cancelledRun);

      await service.transitionStatus({
        runId: 'run_test_123',
        status: RunStatus.Cancelled,
      });

      expect(ledgerService.recordPosting).not.toHaveBeenCalled();
    });

    it('should update status and append event in transaction', async () => {
      const runningRun = { ...mockRun, status: RunStatus.Running };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(runningRun);

      await service.transitionStatus({
        runId: 'run_test_123',
        status: RunStatus.Running,
      });

      expect(mockControlDb.transaction).toHaveBeenCalled();
      expect(runsRepository.updateStatus).toHaveBeenCalled();
      expect(runsRepository.appendEvent).toHaveBeenCalledWith(
        'run_test_123',
        RunStatus.Running,
        null,
        expect.any(Object),
      );
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Full Lifecycle Integration
  // ─────────────────────────────────────────────────────────────────────────────
  describe('full lifecycle', () => {
    it('should handle complete success path: pending -> running -> succeeded', async () => {
      // Step 1: Create run
      const createResult = await service.createRun({
        tenantId: 'tenant_abc',
        installId: 'install_test_123',
        helperId: 'test-helper',
        helperVersion: '1.0.0',
        source: RunSource.N8N,
        surface: RunSurface.Api,
        priceMinor: 100,
        currency: 'USD',
        inputs: { query: 'test' },
      });

      expect(createResult.status).toBe(RunStatus.Pending);

      // Step 2: Transition to running
      const runningRun = { ...mockRun, status: RunStatus.Running };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(runningRun);

      await service.transitionStatus({
        runId: createResult.runId,
        status: RunStatus.Running,
      });

      // Step 3: Transition to succeeded
      const succeededRun = {
        ...mockRun,
        status: RunStatus.Succeeded,
        outputs: { result: 'done' },
        receiptId: 'receipt_123',
      };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(succeededRun);

      await service.transitionStatus({
        runId: createResult.runId,
        status: RunStatus.Succeeded,
        outputs: { result: 'done' },
        receiptId: 'receipt_123',
      });

      // Verify ledger was recorded
      expect(ledgerService.recordPosting).toHaveBeenCalledTimes(1);

      // Verify events were emitted at each stage
      expect(eventsEmitter.emit).toHaveBeenCalledTimes(3); // pending, running, succeeded
    });

    it('should handle failure path: pending -> running -> failed', async () => {
      // Step 1: Create run
      const createResult = await service.createRun({
        tenantId: 'tenant_abc',
        installId: 'install_test_123',
        helperId: 'test-helper',
        helperVersion: '1.0.0',
        source: RunSource.N8N,
        surface: RunSurface.Api,
        priceMinor: 100,
        currency: 'USD',
        inputs: {},
      });

      // Step 2: Transition to running
      const runningRun = { ...mockRun, status: RunStatus.Running };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(runningRun);

      await service.transitionStatus({
        runId: createResult.runId,
        status: RunStatus.Running,
      });

      // Step 3: Transition to failed
      const failedRun = {
        ...mockRun,
        status: RunStatus.Failed,
        error: { reason: 'n8n_error', message: 'Workflow timeout' },
      };
      jest.spyOn(runsRepository, 'updateStatus').mockResolvedValue(failedRun);

      await service.transitionStatus({
        runId: createResult.runId,
        status: RunStatus.Failed,
        error: { reason: 'n8n_error', message: 'Workflow timeout' },
      });

      // Verify ledger was NOT recorded for failed run
      expect(ledgerService.recordPosting).not.toHaveBeenCalled();
    });
  });
});
