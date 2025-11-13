import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { ControlDbService } from '../../database';
import { PolicyService, PolicySurface } from '../policy/policy.service';
import { RunStatus } from './domain/run-status';
import { Run } from './domain/run.entity';
import { CreateRunDto } from './dto/create-run.dto';
import { HelpersRepository } from './repositories/helpers.repository';
import { InstallsRepository } from './repositories/installs.repository';
import {
    CreateRunRecord,
    RunsRepository,
    UpdateRunStatusInput,
} from './repositories/runs.repository';
import { RunTokenService } from './run-token.service';
import { TemporalClient } from './temporal.client';

@Injectable()
export class RunsService {
  private readonly logger = new Logger(RunsService.name);

  constructor(
    private readonly policy: PolicyService,
    private readonly installsRepository: InstallsRepository,
    private readonly helpersRepository: HelpersRepository,
    private readonly runsRepository: RunsRepository,
    private readonly controlDb: ControlDbService,
    private readonly temporal: TemporalClient,
    private readonly runTokens: RunTokenService,
  ) {}

  async createRun(dto: CreateRunDto) {
    const install = await this.installsRepository.findById(dto.installId);
    if (install.helper_id !== dto.helperId) {
      throw new NotFoundException(
        `Install ${dto.installId} does not point to helper ${dto.helperId} (found ${install.helper_id})`,
      );
    }

    const helperVersion = await this.helpersRepository.findVersionOrThrow(dto.helperId, dto.helperVersion);

    if (dto.surface && dto.surface !== install.surface) {
      throw new BadRequestException(
        `Surface mismatch: install ${install.install_id} is registered for ${install.surface}`,
      );
    }

    const manifestResaleMinMinor = helperVersion.manifest.resale?.min_price_minor ?? null;
    const payloadResaleMinMinor = dto.resale?.minPriceMinor ?? null;
    const resaleMinMinor = payloadResaleMinMinor ?? manifestResaleMinMinor ?? undefined;

    const enforcedMinMinor = this.policy.getEnforcedMinMinor({
      surface: install.surface as PolicySurface,
      resaleMinMinor,
    });

    if (dto.priceMinor < enforcedMinMinor) {
      throw new BadRequestException(
        `Price floor violation: requested ${dto.priceMinor} < enforced minimum ${enforcedMinMinor} minor units`,
      );
    }

    const runId = `run_${randomUUID()}`;
    const currency = (dto.currency ?? 'USD').toUpperCase();
    const inputs = dto.inputs ?? {};
    const now = new Date();
    const policySnapshotBase = {
      enforcedMinMinor,
      requestedPriceMinor: dto.priceMinor,
      manifestResaleMinMinor,
      payloadResaleMinMinor,
    };

    const runToken = await this.runTokens.mintToken({
      runId,
      helperId: helperVersion.helperId,
      helperVersion: helperVersion.version,
      installId: install.install_id,
      tenantId: install.tenant_id,
      surface: install.surface,
      currency,
      priceMinor: dto.priceMinor,
      manifest: helperVersion.manifest,
      metadata: dto.metadata ?? undefined,
    });

    const policySnapshot = {
      ...policySnapshotBase,
      runTokenClaims: runToken.claims,
    };

    const createRecord: CreateRunRecord = {
      runId,
      tenantId: install.tenant_id,
      installId: install.install_id,
      helperId: install.helper_id,
      helperVersion: helperVersion.version,
      surface: install.surface,
      status: RunStatus.Pending,
      priceMinor: dto.priceMinor,
      currency,
      inputs,
      policySnapshot,
      createdAt: now,
    };

    const run = await this.controlDb.runInTransaction(async (tx) => {
      const created = await this.runsRepository.create(createRecord, tx);
      await this.runsRepository.appendEvent(
        created.runId,
        RunStatus.Pending,
        {
          policySnapshot,
          runTokenClaims: runToken.claims,
        },
        tx,
      );
      return created;
    });

    try {
      await this.temporal.startRunWorkflow({
        runId,
        installId: install.install_id,
        helperId: helperVersion.helperId,
        helperVersion: helperVersion.version,
        source: dto.source,
        inputs,
        metadata: dto.metadata,
        runToken: runToken.token,
      });
    } catch (error) {
      const dispatchError = {
        reason: 'temporal_dispatch_failed',
        message: (error as Error).message,
      };
      await this.controlDb.runInTransaction(async (tx) => {
        await this.runsRepository.updateStatus(
          {
            runId,
            status: RunStatus.Failed,
            error: dispatchError,
          },
          tx,
        );
        await this.runsRepository.appendEvent(runId, RunStatus.Failed, dispatchError, tx);
      });
      this.logger.error(`Failed to dispatch run workflow for ${runId}`, error as Error);
      throw error;
    }

    this.logger.log(`Run ${runId} persisted with status pending`);

    return this.presentRun(run);
  }

  async getRun(runId: string) {
    const run = await this.runsRepository.findById(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    const events = await this.runsRepository.listEvents(runId);
    return {
      run: this.presentRun(run),
      events: events.map((event) => ({
        eventId: event.eventId,
        runId: event.runId,
        status: event.status,
        detail: event.detail,
        createdAt: event.createdAt.toISOString(),
      })),
    };
  }

  async transitionStatus(input: UpdateRunStatusInput) {
    const run = await this.controlDb.runInTransaction(async (tx) => {
      const updated = await this.runsRepository.updateStatus(input, tx);
      await this.runsRepository.appendEvent(input.runId, input.status, input.error ?? null, tx);
      return updated;
    });
    return this.presentRun(run);
  }

  private presentRun(run: Run) {
    return {
      runId: run.runId,
      status: run.status,
      currency: run.currency,
      priceMinor: run.priceMinor,
      surface: run.surface,
      createdAt: run.createdAt.toISOString(),
      updatedAt: run.updatedAt.toISOString(),
    };
  }
}
