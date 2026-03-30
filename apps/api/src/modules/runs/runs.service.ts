import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { HelperManifest } from '@temir/schemas';
import { InstallPricingSchema, type InstallPricing } from '@temir/schemas';
import type { RunWorkflowAdapterConfig } from '@temir/temporal-contracts';
import type { Kysely, Transaction } from 'kysely';
import { sql } from 'kysely';

import type { AppControlDatabase } from '../../database';
import { CONTROL_DB_KYSELY } from '../../database';
import { injectTraceContext } from '../../observability/otel';
import { DispatchRouterService } from '../host-controller/dispatch-router.service';
import { LedgerService } from '../ledger/ledger.service';
import { TenantBalanceService } from '../ledger/tenant-balance.service';
import { ApiMetricsService } from '../metrics/metrics.service';
import { PolicyService, type PolicySurface } from '../policy/policy.service';
import { ReceiptService } from '../receipt/receipt.service';
import type { TenantContextPayload } from '../tenant';
import { RunStatus } from './domain/run-status';
import type { Run } from './domain/run.entity';
import type { CreateRunDto } from './dto/create-run.dto';
import { RunSource, RunSurface } from './dto/create-run.dto';
import { HelpersRepository } from './repositories/helpers.repository';
import { InstallsRepository } from './repositories/installs.repository';
import type { CreateRunRecord, UpdateRunStatusInput } from './repositories/runs.repository';
import { RunsRepository } from './repositories/runs.repository';
import { RunEventsEmitter } from './run-events.emitter';
import {
  buildSuccessfulRunLedgerEntries,
  isPlatformHostedHelper,
  type LedgerEntryInput,
} from './run-ledger.builder';
import { RunTokenService } from './run-token.service';
import { TemporalClient } from './temporal.client';

export interface IntegrationKeyRunContext {
  integrationKeyId: string;
  dailyBudgetMinor: number | null;
  currency: string;
}

export interface CreateDelegatedRunInput {
  parentRunId: string;
  tenantId: string;
  targetHelperId: string;
  targetVersion?: string;
  inputs?: Record<string, unknown>;
  budgetCeilingMinor?: number;
  timeoutMs?: number;
  awaitResult?: boolean;
  instructions?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class RunsService {
  private readonly logger = new Logger(RunsService.name);

  constructor(
    private readonly policy: PolicyService,
    private readonly installsRepository: InstallsRepository,
    private readonly helpersRepository: HelpersRepository,
    private readonly runsRepository: RunsRepository,
    private readonly receipts: ReceiptService,
    private readonly ledger: LedgerService,
    private readonly tenantBalance: TenantBalanceService,
    @Inject(CONTROL_DB_KYSELY)
    private readonly controlDb: Kysely<AppControlDatabase>,
    private readonly temporal: TemporalClient,
    private readonly runTokens: RunTokenService,
    private readonly eventsEmitter: RunEventsEmitter,
    private readonly dispatchRouter: DispatchRouterService,
    private readonly metrics: ApiMetricsService,
  ) {}

  async createRun(dto: CreateRunDto, options?: { integrationKey?: IntegrationKeyRunContext }) {
    const integrationKey = options?.integrationKey ?? null;
    const install = await this.installsRepository.findById(dto.installId);
    if (install.helper_id !== dto.helperId) {
      throw new NotFoundException(
        `Install ${dto.installId} does not point to helper ${dto.helperId} (found ${install.helper_id})`,
      );
    }
    if (install.tenant_id !== dto.tenantId) {
      throw new ForbiddenException(
        `Install ${dto.installId} does not belong to tenant ${dto.tenantId} (found ${install.tenant_id})`,
      );
    }

    const helperVersion = await this.helpersRepository.findVersionAccessibleOrThrow(
      dto.helperId,
      dto.helperVersion,
      install.tenant_id,
    );

    const surface = (dto.surface ?? install.surface) as RunSurface;
    const policySurface = (surface === RunSurface.Console ? 'api' : surface) as PolicySurface;

    if (dto.surface && dto.surface !== install.surface) {
      throw new BadRequestException(
        `Surface mismatch: install ${install.install_id} is registered for ${install.surface}`,
      );
    }

    const manifestResaleMinMinor = helperVersion.manifest.resale?.min_price_minor ?? null;
    const payloadResaleMinMinor = dto.resale?.minPriceMinor ?? null;
    const resaleMinMinor = payloadResaleMinMinor ?? manifestResaleMinMinor ?? undefined;

    const installPricing = this.parseInstallPricing(install.install_pricing);
    const hostProfile =
      (helperVersion.manifest.host_requirements &&
        (helperVersion.manifest.host_requirements as any).profile) ||
      null;
    const pricingDecision = this.policy.computeRunPricing({
      surface: policySurface,
      manifestPricing: helperVersion.manifest.pricing,
      resaleMinMinor,
      installPricing,
      trialUsage: {
        runsUsed: install.trial_runs_used ?? 0,
        creditsUsedMinor: install.trial_credits_used_minor ?? 0,
      },
      hostProfile,
    });

    if (dto.priceMinor > 0 && dto.priceMinor < pricingDecision.chargedPriceMinor) {
      throw new BadRequestException(
        `Price floor violation: requested ${dto.priceMinor} < enforced price ${pricingDecision.chargedPriceMinor}`,
      );
    }

    const chargedPriceMinor = pricingDecision.chargedPriceMinor;

    if (chargedPriceMinor > 0 && process.env.TENANT_BALANCE_ENFORCEMENT_ENABLED === 'true') {
      const balanceMinor = await this.tenantBalance.getBalanceMinor(install.tenant_id);
      if (balanceMinor < chargedPriceMinor) {
        throw new BadRequestException(
          `Insufficient tenant balance: required ${chargedPriceMinor}, available ${balanceMinor}`,
        );
      }
    }

    const runId = `run_${randomUUID()}`;
    const manifestCurrency = helperVersion.manifest.pricing.currency ?? 'USD';
    const installCurrency = installPricing.currency ?? manifestCurrency;
    const currency = (dto.currency ?? installCurrency).toUpperCase();

    if (manifestCurrency.toUpperCase() !== currency || installCurrency.toUpperCase() !== currency) {
      throw new BadRequestException(
        `Currency mismatch: manifest=${manifestCurrency}, install=${installCurrency}, run=${currency}`,
      );
    }
    if (integrationKey && integrationKey.currency.toUpperCase() !== currency) {
      throw new BadRequestException(
        `Currency mismatch: integration_key=${integrationKey.currency}, run=${currency}`,
      );
    }
    const inputs = dto.inputs ?? {};
    const adapterConfig = this.buildAdapterConfig(helperVersion.manifest);
    const now = new Date();
    const policySnapshotBase = {
      enforcedMinMinor: pricingDecision.enforcedMinMinor,
      requestedPriceMinor: dto.priceMinor,
      manifestResaleMinMinor,
      payloadResaleMinMinor,
      pricing: {
        mode: pricingDecision.mode,
        chargedPriceMinor,
        listPriceMinor: pricingDecision.listPriceMinor,
        enforcedMinMinor: pricingDecision.enforcedMinMinor,
        trialApplied: pricingDecision.trialApplied,
      },
      installPricing,
    };

    const runToken = await this.runTokens.mintToken({
      runId,
      helperId: helperVersion.helperId,
      helperVersion: helperVersion.version,
      installId: install.install_id,
      tenantId: install.tenant_id,
      surface,
      currency,
      priceMinor: chargedPriceMinor,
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
      surface,
      status: RunStatus.Pending,
      priceMinor: chargedPriceMinor,
      currency,
      integrationKeyId: integrationKey?.integrationKeyId ?? null,
      inputs,
      policySnapshot,
      createdAt: now,
    };

    const run = await this.controlDb
      .transaction()
      .execute(async (tx: Transaction<AppControlDatabase>) => {
        if (integrationKey) {
          await this.reserveIntegrationKeyBudget(tx, {
            integrationKeyId: integrationKey.integrationKeyId,
            dailyBudgetMinor: integrationKey.dailyBudgetMinor,
            currency,
            amountMinor: chargedPriceMinor,
            now,
          });
        }
        if (pricingDecision.trialApplied) {
          await this.installsRepository.incrementTrialUsage(
            install.install_id,
            {
              runs: pricingDecision.trialDeltas.runsDelta,
              creditsMinor: pricingDecision.trialDeltas.creditsDeltaMinor,
            },
            tx,
          );
        }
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

    // Emit SSE event for pending status
    this.eventsEmitter.emit({
      runId: run.runId,
      status: RunStatus.Pending,
      tenantId: run.tenantId,
      timestamp: run.createdAt,
    });

    // Route the run to the appropriate dispatch target based on execution level
    const dispatchResult = await this.dispatchRouter.route({
      helperId: helperVersion.helperId,
      helperVersion: helperVersion.version,
      runId,
      tenantId: install.tenant_id,
      surface,
    });

    this.logger.log({
      msg: 'Resolved dispatch target',
      runId,
      executionLevel: dispatchResult.executionLevel,
      targetType: dispatchResult.target.type,
      builderTenantId: dispatchResult.builderTenantId,
    });

    const traceContextCarrier: Record<string, string> = {};
    injectTraceContext(traceContextCarrier);
    const traceContext =
      Object.keys(traceContextCarrier).length > 0 ? traceContextCarrier : undefined;

    try {
      await this.temporal.startRunWorkflow({
        runId,
        installId: install.install_id,
        helperId: helperVersion.helperId,
        helperVersion: helperVersion.version,
        tenantId: install.tenant_id,
        surface,
        priceMinor: chargedPriceMinor,
        currency,
        source: dto.source,
        inputs,
        metadata: dto.metadata,
        runToken: runToken.token,
        traceContext,
        // Pass dispatch routing info to Temporal workflow
        executionLevel: dispatchResult.executionLevel,
        builderTenantId: dispatchResult.builderTenantId,
        dispatchTarget: dispatchResult.target,
        estimatedCostMinor: dispatchResult.estimatedCostMinor,
        adapterConfig,
        interactions: helperVersion.manifest.interactions,
      });
    } catch (error) {
      const dispatchError = {
        reason: 'temporal_dispatch_failed',
        message: (error as Error).message,
      };
      await this.controlDb.transaction().execute(async (tx: Transaction<AppControlDatabase>) => {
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

      // Emit SSE event for dispatch failure
      this.eventsEmitter.emit({
        runId,
        status: RunStatus.Failed,
        tenantId: install.tenant_id,
        timestamp: new Date(),
        error: dispatchError,
      });

      this.logger.error(`Failed to dispatch run workflow for ${runId}`, error as Error);
      throw error;
    }

    this.logger.log(`Run ${runId} persisted with status pending`);

    return this.presentRun(run);
  }

  private async reserveIntegrationKeyBudget(
    tx: Transaction<AppControlDatabase>,
    input: {
      integrationKeyId: string;
      dailyBudgetMinor: number | null;
      currency: string;
      amountMinor: number;
      now: Date;
    },
  ): Promise<void> {
    const q = tx.withSchema('app_control');
    const day = input.now.toISOString().slice(0, 10);

    // Ensure usage row exists for the day.
    await q
      .insertInto('integration_key_daily_usage')
      .values({
        integration_key_id: input.integrationKeyId,
        day,
        spent_minor: 0,
        currency: input.currency,
      })
      .onConflict((oc) => oc.columns(['integration_key_id', 'day']).doNothing())
      .execute();

    // Track spend and enforce optional daily budget.
    if (input.amountMinor > 0) {
      const update = q
        .updateTable('integration_key_daily_usage')
        .set({
          spent_minor: sql<number>`spent_minor + ${input.amountMinor}`,
          currency: input.currency,
        })
        .where('integration_key_id', '=', input.integrationKeyId)
        .where('day', '=', day);

      const res =
        input.dailyBudgetMinor == null
          ? await update.executeTakeFirst()
          : await update
              .where(sql<boolean>`spent_minor + ${input.amountMinor} <= ${input.dailyBudgetMinor}`)
              .executeTakeFirst();

      const updated = Number(res?.numUpdatedRows ?? 0);
      if (updated !== 1) {
        throw new BadRequestException('integration_key_daily_budget_exceeded');
      }
    }

    await q
      .updateTable('integration_keys')
      .set({ last_used_at: input.now })
      .where('integration_key_id', '=', input.integrationKeyId)
      .executeTakeFirst();
  }

  async getRun(runId: string) {
    const run = await this.runsRepository.findById(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    const events = await this.runsRepository.listEvents(runId);
    const receipt = await this.safeGetReceipt(run);
    return {
      run: this.presentRun(run),
      receipt,
      events: events.map((event) => ({
        eventId: event.eventId,
        runId: event.runId,
        status: event.status,
        detail: event.detail,
        createdAt: event.createdAt.toISOString(),
      })),
    };
  }

  async startDelegatedRun(input: CreateDelegatedRunInput) {
    const parentRun = await this.runsRepository.findById(input.parentRunId);
    if (!parentRun) {
      throw new NotFoundException(`Parent run ${input.parentRunId} not found`);
    }
    if (parentRun.tenantId !== input.tenantId) {
      throw new ForbiddenException(
        `Parent run ${input.parentRunId} does not belong to tenant ${input.tenantId}`,
      );
    }
    if (parentRun.status !== RunStatus.Running && parentRun.status !== RunStatus.AwaitingSubAgent) {
      throw new BadRequestException(
        `Parent run ${input.parentRunId} cannot delegate while ${parentRun.status}`,
      );
    }

    const parentVersion = await this.helpersRepository.findVersionAccessibleOrThrow(
      parentRun.helperId,
      parentRun.helperVersion,
      input.tenantId,
    );
    const delegationPolicy = parentVersion.manifest.agent?.delegation;
    if (!delegationPolicy?.enabled) {
      throw new BadRequestException(
        `Helper ${parentRun.helperId}@${parentRun.helperVersion} is not allowed to delegate`,
      );
    }

    const nextDepth = (parentRun.runDepth ?? 0) + 1;
    if (nextDepth > delegationPolicy.max_depth) {
      throw new BadRequestException(
        `Delegation depth exceeded: ${nextDepth} > ${delegationPolicy.max_depth}`,
      );
    }

    const childVersion = input.targetVersion
      ? await this.helpersRepository.findVersionAccessibleOrThrow(
          input.targetHelperId,
          input.targetVersion,
          input.tenantId,
        )
      : await this.helpersRepository.findLatestAccessible(input.targetHelperId, input.tenantId);

    const childCategories = new Set(childVersion.manifest.categories ?? []);
    const helperAllowed =
      delegationPolicy.runtime_discovery ||
      delegationPolicy.allowed_helpers.includes(input.targetHelperId) ||
      delegationPolicy.allowed_categories.some((category) => childCategories.has(category));

    if (!helperAllowed) {
      throw new ForbiddenException(
        `Delegation to helper ${input.targetHelperId} is not allowed by manifest policy`,
      );
    }

    if (childVersion.manifest.agent?.callable === false) {
      throw new BadRequestException(
        `Helper ${input.targetHelperId}@${childVersion.version} is not callable as a sub-agent`,
      );
    }

    const install = await this.installsRepository.findByTenantHelperSurface(
      input.tenantId,
      input.targetHelperId,
      parentRun.surface as RunSurface,
    );
    if (!install) {
      throw new NotFoundException(
        `No install found for helper ${input.targetHelperId} on surface ${parentRun.surface}`,
      );
    }

    const runGroupId = parentRun.runGroupId ?? parentRun.runId;
    const parentBudgetMinor =
      typeof parentRun.policySnapshot?.runTokenClaims === 'object' &&
      parentRun.policySnapshot?.runTokenClaims &&
      typeof (parentRun.policySnapshot.runTokenClaims as Record<string, unknown>).max_budget_minor === 'number'
        ? Number((parentRun.policySnapshot.runTokenClaims as Record<string, unknown>).max_budget_minor)
        : Math.max(parentRun.priceMinor, 0);
    const requestedBudgetMinor = Math.max(0, input.budgetCeilingMinor ?? 0);
    const budgetCeilingMinor =
      delegationPolicy.budget_strategy === 'fixed_ceiling'
        ? Math.min(
            requestedBudgetMinor || delegationPolicy.per_agent_budget_minor || parentBudgetMinor,
            delegationPolicy.per_agent_budget_minor || parentBudgetMinor,
          )
        : delegationPolicy.budget_strategy === 'unlimited'
          ? requestedBudgetMinor || parentBudgetMinor
          : Math.min(requestedBudgetMinor || parentBudgetMinor, parentBudgetMinor);
    const childMetadata = {
      ...(input.metadata ?? {}),
      temir: {
        ...((input.metadata?.temir as Record<string, unknown> | undefined) ?? {}),
        delegation: {
          parentRunId: parentRun.runId,
          runGroupId,
          runDepth: nextDepth,
          budgetCeilingMinor,
          timeoutMs: input.timeoutMs ?? 60_000,
          awaitResult: input.awaitResult ?? true,
          instructions: input.instructions ?? null,
        },
      },
    };

    const created = await this.createRun({
      tenantId: input.tenantId,
      installId: install.install_id,
      helperId: input.targetHelperId,
      helperVersion: childVersion.version,
      source: RunSource.ExternalHttp,
      surface: parentRun.surface as RunSurface,
      priceMinor: budgetCeilingMinor,
      currency: parentRun.currency,
      inputs: input.inputs ?? {},
      metadata: childMetadata,
    });

    await this.controlDb.transaction().execute(async (tx: Transaction<AppControlDatabase>) => {
      await this.runsRepository.updateLineage(
        {
          runId: created.runId,
          parentRunId: parentRun.runId,
          runGroupId,
          runDepth: nextDepth,
        },
        tx,
      );
      await this.runsRepository.updateStatus(
        {
          runId: parentRun.runId,
          status: RunStatus.AwaitingSubAgent,
        },
        tx,
      );
      await this.runsRepository.appendEvent(
        parentRun.runId,
        RunStatus.AwaitingSubAgent,
        {
          type: 'sub_agent_requested',
          childRunId: created.runId,
          targetHelperId: input.targetHelperId,
          runGroupId,
          depth: nextDepth,
          budgetMinor: budgetCeilingMinor,
        },
        tx,
      );
    });

    this.eventsEmitter.emit({
      runId: parentRun.runId,
      status: RunStatus.AwaitingSubAgent,
      tenantId: parentRun.tenantId,
      timestamp: new Date(),
      detail: {
        type: 'sub_agent_requested',
        childRunId: created.runId,
        targetHelperId: input.targetHelperId,
        runGroupId,
        depth: nextDepth,
        budgetMinor: budgetCeilingMinor,
      },
    });

    return {
      childRunId: created.runId,
      runGroupId,
      runDepth: nextDepth,
      helperId: input.targetHelperId,
      helperVersion: childVersion.version,
    };
  }

  async getDelegatedRun(parentRunId: string, childRunId: string, tenantId: string) {
    const [parentRun, childRun] = await Promise.all([
      this.runsRepository.findById(parentRunId),
      this.runsRepository.findById(childRunId),
    ]);

    if (!parentRun) {
      throw new NotFoundException(`Parent run ${parentRunId} not found`);
    }
    if (!childRun) {
      throw new NotFoundException(`Child run ${childRunId} not found`);
    }
    if (parentRun.tenantId !== tenantId || childRun.tenantId !== tenantId) {
      throw new ForbiddenException(`Delegated run does not belong to tenant ${tenantId}`);
    }
    if (childRun.parentRunId !== parentRunId) {
      throw new BadRequestException(
        `Run ${childRunId} is not a delegated child of parent run ${parentRunId}`,
      );
    }

    if (
      parentRun.status === RunStatus.AwaitingSubAgent &&
      (childRun.status === RunStatus.Succeeded ||
        childRun.status === RunStatus.Failed ||
        childRun.status === RunStatus.Cancelled ||
        childRun.status === RunStatus.Refunded)
    ) {
      await this.controlDb.transaction().execute(async (tx: Transaction<AppControlDatabase>) => {
        await this.runsRepository.updateStatus(
          {
            runId: parentRunId,
            status: RunStatus.Running,
          },
          tx,
        );
        await this.runsRepository.appendEvent(
          parentRunId,
          RunStatus.Running,
          {
            type:
              childRun.status === RunStatus.Succeeded
                ? 'sub_agent_succeeded'
                : childRun.status === RunStatus.Failed
                  ? 'sub_agent_failed'
                  : 'sub_agent_timeout',
            childRunId,
            targetHelperId: childRun.helperId,
            runGroupId: childRun.runGroupId,
            depth: childRun.runDepth,
            costMinor: childRun.priceMinor,
          },
          tx,
        );
      });

      this.eventsEmitter.emit({
        runId: parentRunId,
        status: RunStatus.Running,
        tenantId,
        timestamp: new Date(),
        detail: {
          type:
            childRun.status === RunStatus.Succeeded
              ? 'sub_agent_succeeded'
              : childRun.status === RunStatus.Failed
                ? 'sub_agent_failed'
                : 'sub_agent_timeout',
          childRunId,
          targetHelperId: childRun.helperId,
          runGroupId: childRun.runGroupId,
          depth: childRun.runDepth,
          costMinor: childRun.priceMinor,
        },
      });
    }

    return childRun;
  }

  async requestCancelRun(runId: string, reason: string | undefined, ctx: TenantContextPayload) {
    const run = await this.runsRepository.findById(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    if (run.tenantId !== ctx.tenantId) {
      throw new ForbiddenException(`Run ${runId} does not belong to tenant ${ctx.tenantId}`);
    }

    if (run.status === RunStatus.Cancelled) {
      return { runId, status: run.status, cancelRequested: false };
    }

    if (
      run.status !== RunStatus.Pending &&
      run.status !== RunStatus.Running &&
      run.status !== RunStatus.AwaitingInteraction &&
      run.status !== RunStatus.AwaitingSubAgent
    ) {
      throw new BadRequestException(`Run ${runId} cannot be cancelled (status=${run.status})`);
    }

    await this.temporal.signalCancelRun(runId);

    const detail = {
      action: 'cancel_requested',
      requestedBy: ctx.userId,
      reason: reason ?? null,
      requestedAt: new Date().toISOString(),
    };

    // Record an audit event without changing status.
    await this.runsRepository.appendEvent(runId, run.status, detail);
    this.eventsEmitter.emit({
      runId,
      status: run.status,
      tenantId: run.tenantId,
      timestamp: new Date(),
      detail,
    });

    return { runId, status: run.status, cancelRequested: true };
  }

  async transitionStatus(input: UpdateRunStatusInput) {
    const run = await this.controlDb
      .transaction()
      .execute(async (tx: Transaction<AppControlDatabase>) => {
        const updated = await this.runsRepository.updateStatus(input, tx);
        await this.runsRepository.appendEvent(input.runId, input.status, input.error ?? null, tx);
        return updated;
      });

    if (input.status === RunStatus.Succeeded) {
      await this.recordLedger(run);
    }

    // Emit SSE event for real-time updates
    this.eventsEmitter.emit({
      runId: run.runId,
      status: run.status,
      tenantId: run.tenantId,
      timestamp: run.updatedAt,
      outputs: run.outputs,
      error: run.error,
      receiptId: run.receiptId,
      detail: input.error ?? null,
    });

    this.logger.debug(`Emitted SSE event for run ${run.runId}: ${run.status}`);
    this.metrics.recordRunTransition(run);

    return this.presentRun(run);
  }

  private presentRun(run: Run) {
    return {
      runId: run.runId,
      status: run.status,
      currency: run.currency,
      priceMinor: run.priceMinor,
      platformCostMinor: run.platformCostMinor,
      surface: run.surface,
      outputs: run.outputs ?? {},
      receiptId: run.receiptId,
      createdAt: run.createdAt.toISOString(),
      updatedAt: run.updatedAt.toISOString(),
    };
  }

  private async recordLedger(run: Run) {
    if (!this.policy.isBillingEnabled()) {
      this.logger.log(
        { runId: run.runId, helperId: run.helperId },
        'Skipping run ledger posting because billing is disabled',
      );
      return;
    }

    const helperVersion = await this.helpersRepository.findVersionOrThrow(
      run.helperId,
      run.helperVersion,
    );
    const needsHostingPosting =
      (run.platformCostMinor ?? 0) > 0 && isPlatformHostedHelper(helperVersion.manifest);

    let ownerTenantId: string | null | undefined;
    if (needsHostingPosting) {
      ownerTenantId = await this.helpersRepository.findOwnerTenantId(run.helperId);
      if (!ownerTenantId) {
        this.logger.warn(
          { runId: run.runId, helperId: run.helperId },
          'Skipping hosting cost posting because helper owner_tenant_id is missing',
        );
      }
    }

    const entries: LedgerEntryInput[] = buildSuccessfulRunLedgerEntries({
      run,
      manifest: helperVersion.manifest,
      ownerTenantId,
    });

    await this.ledger.recordPosting(entries);
  }

  private async safeGetReceipt(run: Run) {
    if (!run.receiptId) return null;
    try {
      const receipt = await this.receipts.getByRunId(run.runId);
      return {
        receiptId: receipt.receiptId,
        hostId: receipt.hostId,
        createdAt: receipt.createdAt.toISOString(),
        json: receipt.json,
        pdfUrl: receipt.pdfUrl,
      };
    } catch {
      return null;
    }
  }

  private parseInstallPricing(raw: unknown): InstallPricing {
    const parsed = InstallPricingSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      this.logger.warn(
        { err: parsed.error.format() },
        'Install pricing failed validation; falling back to paid mode',
      );
      return { mode: 'paid', currency: 'USD' };
    }
    return parsed.data;
  }

  private buildAdapterConfig(manifest: HelperManifest): RunWorkflowAdapterConfig | undefined {
    const adapter = manifest.adapter;
    if (!adapter) {
      return undefined;
    }

    return {
      type: adapter.type,
      endpoint: adapter.endpoint,
      provider: adapter.provider,
      modelId: adapter.model_id,
      autoConfig: adapter.auto_config,
      auth: adapter.auth,
      inputMapping: adapter.input_mapping,
      outputMapping: adapter.output_mapping,
      timeoutMs: adapter.timeout_ms,
      retryPolicy: adapter.retry_policy
        ? {
            maxRetries: adapter.retry_policy.max_retries,
            backoffMs: adapter.retry_policy.backoff_ms,
          }
        : undefined,
      pollIntervalMs: adapter.poll_interval_ms,
      callbackUrl: adapter.callback_url,
      headers: adapter.headers,
    };
  }
}
