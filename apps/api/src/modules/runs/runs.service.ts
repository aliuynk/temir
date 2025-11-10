import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PoolClient } from 'pg';

import { ControlDbService } from '../../database';
import { PolicyService } from '../policy/policy.service';
import { CreateRunDto, RunSurface } from './dto/create-run.dto';
import { TemporalClient } from './temporal.client';

interface InstallRow {
  install_id: string;
  tenant_id: string;
  helper_id: string;
  surface: RunSurface;
}

interface HelperVersionRow {
  helper_id: string;
  version: string;
  manifest: Record<string, any> | null;
}

interface RunRow {
  run_id: string;
  tenant_id: string;
  install_id: string;
  helper_id: string;
  helper_version: string;
  surface: string;
  status: string;
  price_minor: number;
  currency: string;
  inputs: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

@Injectable()
export class RunsService {
  private readonly logger = new Logger(RunsService.name);

  constructor(
    private readonly policy: PolicyService,
    private readonly controlDb: ControlDbService,
    private readonly temporal: TemporalClient,
  ) {}

  /**
   * Persist a new run request, enforce pricing policy, and dispatch the Temporal workflow.
   * This is the backbone for every surface (Slack/hosted/API) so we keep it lean,
   * transactional, and explicitly capture the policy snapshot used for enforcement.
   */
  async createRun(dto: CreateRunDto) {
    const install = await this.findInstall(dto.installId);
    if (install.helper_id !== dto.helperId) {
      throw new NotFoundException(
        `Install ${dto.installId} does not point to helper ${dto.helperId} (found ${install.helper_id})`,
      );
    }

    const helperVersion = await this.findHelperVersion(dto.helperId, dto.helperVersion);

    if (dto.surface && dto.surface !== install.surface) {
      throw new BadRequestException(
        `Surface mismatch: install ${install.install_id} is registered for ${install.surface}`,
      );
    }

    const manifestResaleMinUsd = helperVersion.manifest?.resale?.min_price_usd;
    const resaleMinUsd = dto.resale?.minPriceUsd ?? manifestResaleMinUsd;

    const enforcedMinUsd = this.policy.getEnforcedMinUsd({
      surface: install.surface,
      resaleMinUsd,
    });
    const enforcedMinMinor = Math.ceil(enforcedMinUsd * 100);

    if (dto.priceMinor < enforcedMinMinor) {
      throw new BadRequestException(
        `Price floor violation: requested ${dto.priceMinor} < enforced minimum ${enforcedMinMinor} minor units`,
      );
    }

    const runId = `run_${randomUUID()}`;
    const currency = (dto.currency ?? 'USD').toUpperCase();
    const inputs = dto.inputs ?? {};
    const now = new Date();
    const policySnapshot = {
      enforcedMinUsd,
      requestedPriceMinor: dto.priceMinor,
      manifestResaleMinUsd: manifestResaleMinUsd ?? null,
      payloadResaleMinUsd: dto.resale?.minPriceUsd ?? null,
    };

    const createdRun = await this.controlDb.runInTransaction(async (client: PoolClient) => {
      const insertRun = await client.query<RunRow>(
        `
          insert into app_control.runs (
            run_id,
            tenant_id,
            install_id,
            helper_id,
            helper_version,
            surface,
            status,
            price_minor,
            currency,
            inputs,
            policy_snapshot,
            created_at,
            updated_at
          ) values (
            $1, $2, $3, $4, $5, $6, 'pending', $7, $8, $9, $10, $11, $11
          )
          returning *
        `,
        [
          runId,
          install.tenant_id,
          install.install_id,
          install.helper_id,
          helperVersion.version,
          install.surface,
          dto.priceMinor,
          currency,
          inputs,
          policySnapshot,
          now,
        ],
      );

      return insertRun.rows[0];
    });

    try {
      await this.temporal.startRunWorkflow({
        runId,
        installId: install.install_id,
        helperId: helperVersion.helper_id,
        helperVersion: helperVersion.version,
        source: dto.source,
        inputs,
        metadata: dto.metadata,
      });
    } catch (error) {
      const failureTimestamp = new Date();
      this.logger.error(`Failed to dispatch run workflow for ${runId}`, error as Error);
      await this.controlDb.query(
        `
          update app_control.runs
          set status = 'failed',
              error = $2,
              updated_at = $3
          where run_id = $1
        `,
        [runId, { reason: 'temporal_dispatch_failed', message: (error as Error).message }, failureTimestamp],
      );
      throw error;
    }

    this.logger.log(`Run ${runId} persisted with status pending`);

    return {
      runId,
      status: createdRun.status,
      currency: createdRun.currency,
      priceMinor: createdRun.price_minor,
      surface: createdRun.surface,
      createdAt:
        createdRun.created_at instanceof Date
          ? createdRun.created_at.toISOString()
          : new Date(createdRun.created_at).toISOString(),
    };
  }

  async getRun(runId: string) {
    const result = await this.controlDb.query<RunRow>(
      `select * from app_control.runs where run_id = $1 limit 1`,
      [runId],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    return result.rows[0];
  }

  private async findInstall(installId: string): Promise<InstallRow> {
    const result = await this.controlDb.query<InstallRow>(
      `
        select install_id, tenant_id, helper_id, surface
        from app_control.installs
        where install_id = $1
        limit 1
      `,
      [installId],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException(`Install ${installId} not registered`);
    }
    return result.rows[0];
  }

  private async findHelperVersion(helperId: string, version: string): Promise<HelperVersionRow> {
    const result = await this.controlDb.query<HelperVersionRow>(
      `
        select helper_id, version, manifest
        from app_control.helper_versions
        where helper_id = $1 and version = $2
        limit 1
      `,
      [helperId, version],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException(`Helper version ${helperId}@${version} not found`);
    }
    return result.rows[0];
  }
}


