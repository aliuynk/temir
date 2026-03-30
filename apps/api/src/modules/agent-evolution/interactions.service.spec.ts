import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import type { Kysely, Transaction } from 'kysely';

import { InteractionsService } from './interactions.service';
import type { AppControlDatabase } from '../../database';
import { CONTROL_DB_KYSELY } from '../../database';
import type { InteractionRow } from './repositories/interactions.repository';
import { InteractionsRepository } from './repositories/interactions.repository';
import { RunStatus } from '../runs/domain/run-status';
import type { Run } from '../runs/domain/run.entity';
import { RunsRepository } from '../runs/repositories/runs.repository';
import { RunEventsEmitter } from '../runs/run-events.emitter';
import { TemporalClient } from '../runs/temporal.client';

describe('InteractionsService', () => {
  let service: InteractionsService;
  let interactionsRepo: InteractionsRepository;
  let runsRepo: RunsRepository;
  let eventsEmitter: RunEventsEmitter;
  let temporal: TemporalClient;

  const mockRun: Run = {
    runId: 'run_123',
    tenantId: 'tenant_abc',
    installId: 'install_123',
    helperId: 'helper_invoice',
    helperVersion: '1.0.0',
    surface: 'api',
    status: RunStatus.Running,
    priceMinor: 100,
    currency: 'USD',
    platformCostMinor: 0,
    integrationKeyId: null,
    inputs: {},
    policySnapshot: {},
    error: null,
    outputs: {},
    receiptId: null,
    hostId: null,
    parentRunId: null,
    runGroupId: null,
    runDepth: 0,
    createdAt: new Date('2026-02-01T00:00:00Z'),
    updatedAt: new Date('2026-02-01T00:00:00Z'),
  };

  const mockInteraction: InteractionRow = {
    interactionId: 'int_123',
    runId: 'run_123',
    tenantId: 'tenant_abc',
    interactionName: 'confirm_vendor',
    status: 'pending',
    prompt: 'Please confirm vendor',
    context: { candidates: ['Acme', 'ACME LTD'] },
    inputsSchema: [],
    dynamicOptions: null,
    responseData: null,
    responseAction: null,
    responderType: null,
    responderId: null,
    priority: 'high',
    requiresApproval: false,
    sequence: 1,
    deadline: new Date('2026-02-01T00:05:00Z'),
    createdAt: new Date('2026-02-01T00:01:00Z'),
    respondedAt: null,
  };

  beforeEach(async () => {
    const mockTx = {} as Transaction<AppControlDatabase>;
    const mockDb = {
      transaction: jest.fn().mockReturnValue({
        execute: jest
          .fn()
          .mockImplementation(
            async (fn: (tx: Transaction<AppControlDatabase>) => Promise<unknown>) => fn(mockTx),
          ),
      }),
    } as unknown as Kysely<AppControlDatabase>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InteractionsService,
        {
          provide: CONTROL_DB_KYSELY,
          useValue: mockDb,
        },
        {
          provide: InteractionsRepository,
          useValue: {
            create: jest.fn().mockResolvedValue(mockInteraction),
            respond: jest.fn().mockResolvedValue({
              ...mockInteraction,
              status: 'responded',
              responseAction: 'respond',
              respondedAt: new Date('2026-02-01T00:02:00Z'),
            }),
            findById: jest.fn().mockResolvedValue(mockInteraction),
            markTimedOut: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: RunsRepository,
          useValue: {
            findById: jest.fn().mockResolvedValue(mockRun),
            updateStatus: jest.fn().mockResolvedValue({
              ...mockRun,
              status: RunStatus.AwaitingInteraction,
            }),
            appendEvent: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: RunEventsEmitter,
          useValue: {
            emit: jest.fn(),
          },
        },
        {
          provide: TemporalClient,
          useValue: {
            signalInteractionResponse: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<InteractionsService>(InteractionsService);
    interactionsRepo = module.get<InteractionsRepository>(InteractionsRepository);
    runsRepo = module.get<RunsRepository>(RunsRepository);
    eventsEmitter = module.get<RunEventsEmitter>(RunEventsEmitter);
    temporal = module.get<TemporalClient>(TemporalClient);
  });

  describe('markInteractionTimedOut', () => {
    it('marks the interaction timed out and resumes the run when requested', async () => {
      await service.markInteractionTimedOut(
        'run_123',
        'int_123',
        'tenant_abc',
        RunStatus.Running,
      );

      expect(interactionsRepo.markTimedOut).toHaveBeenCalledWith('int_123', expect.any(Object));
      expect(runsRepo.updateStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          runId: 'run_123',
          status: RunStatus.Running,
        }),
        expect.any(Object),
      );
      expect(runsRepo.appendEvent).toHaveBeenCalledWith(
        'run_123',
        RunStatus.Running,
        expect.objectContaining({ type: 'interaction_timeout' }),
        expect.any(Object),
      );
      expect(eventsEmitter.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          runId: 'run_123',
          status: RunStatus.Running,
        }),
      );
    });
  });

  describe('createInteractionRequest', () => {
    it('marks run as awaiting_interaction and emits event', async () => {
      const created = await service.createInteractionRequest({
        interactionId: 'int_123',
        runId: 'run_123',
        tenantId: 'tenant_abc',
        interactionName: 'confirm_vendor',
        prompt: 'Please confirm vendor',
        context: null,
        inputsSchema: [],
        dynamicOptions: null,
        priority: 'high',
        requiresApproval: false,
        sequence: 1,
        deadline: new Date('2026-02-01T00:05:00Z'),
      });

      expect(created.interactionId).toBe('int_123');
      expect(runsRepo.updateStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          runId: 'run_123',
          status: RunStatus.AwaitingInteraction,
        }),
        expect.any(Object),
      );
      expect(runsRepo.appendEvent).toHaveBeenCalledWith(
        'run_123',
        RunStatus.AwaitingInteraction,
        expect.objectContaining({ type: 'interaction_requested' }),
        expect.any(Object),
      );
      expect(eventsEmitter.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          runId: 'run_123',
          status: RunStatus.AwaitingInteraction,
        }),
      );
    });
  });

  describe('respondToInteraction', () => {
    it('signals Temporal and returns run to running state', async () => {
      const updated = await service.respondToInteraction(
        'run_123',
        'int_123',
        'tenant_abc',
        'user_123',
        'human',
        'respond',
        { vendorId: 'vendor_456' },
        'confirmed',
      );

      expect(updated.status).toBe('responded');
      expect(temporal.signalInteractionResponse).toHaveBeenCalledWith(
        'run_123',
        expect.objectContaining({
          interactionId: 'int_123',
          action: 'respond',
          responderType: 'human',
          responderId: 'user_123',
        }),
      );
      expect(runsRepo.updateStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          runId: 'run_123',
          status: RunStatus.Running,
        }),
        expect.any(Object),
      );
      expect(runsRepo.appendEvent).toHaveBeenCalledWith(
        'run_123',
        RunStatus.Running,
        expect.objectContaining({ type: 'interaction_responded' }),
        expect.any(Object),
      );
    });

    it('records skip action as interaction_skipped', async () => {
      jest.spyOn(interactionsRepo, 'respond').mockResolvedValue({
        ...mockInteraction,
        status: 'skipped',
        responseAction: 'skip',
        respondedAt: new Date('2026-02-01T00:02:00Z'),
      });

      const updated = await service.respondToInteraction(
        'run_123',
        'int_123',
        'tenant_abc',
        'user_123',
        'human',
        'skip',
        null,
      );

      expect(updated.status).toBe('skipped');
      expect(runsRepo.appendEvent).toHaveBeenCalledWith(
        'run_123',
        RunStatus.Running,
        expect.objectContaining({ type: 'interaction_skipped' }),
        expect.any(Object),
      );
    });

    it('does not mutate DB state if Temporal signaling fails', async () => {
      jest
        .spyOn(temporal, 'signalInteractionResponse')
        .mockRejectedValue(new Error('temporal unavailable'));

      await expect(
        service.respondToInteraction(
          'run_123',
          'int_123',
          'tenant_abc',
          'user_123',
          'human',
          'respond',
          { value: 'x' },
        ),
      ).rejects.toThrow('temporal unavailable');

      expect(interactionsRepo.respond).not.toHaveBeenCalled();
      expect(runsRepo.updateStatus).not.toHaveBeenCalledWith(
        expect.objectContaining({ status: RunStatus.Running }),
        expect.any(Object),
      );
    });
  });
});
