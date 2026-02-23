import { createHash } from 'crypto';

import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { RESOURCE_PROFILES, type HostProfile, type HostJobSpec } from '@temir/schemas';

import type {
  HostControllerConfig,
  CreateJobRequest,
  CreateJobResponse,
  JobCompletionResult,
  JobFilter,
  K8sJobMetadata,
  JobEvent,
  ResourceUsage,
} from './host-controller.types';
import { K8sClientService, type K8sJobStatus } from './k8s-client.service';
import { ApiMetricsService } from '../metrics/metrics.service';
import { ReceiptSigner } from '../receipt/receipt.signer';
import { StorageService } from '../uploads/storage.service';
import { HostJobsRepository, type HostJobRow } from './repositories/host-jobs.repository';

/**
 * HostControllerService orchestrates native container execution on Kubernetes.
 *
 * Responsibilities:
 * 1. Create and manage Kubernetes Jobs for L2/L3 helper execution
 * 2. Monitor job status and handle completion/failure
 * 3. Compute platform costs from resource usage
 * 4. Build and register receipts
 *
 * This service is the bridge between the Temporal workflow and Kubernetes.
 *
 * Modes:
 * - DRY_RUN: Simulates K8s operations (for testing without a cluster)
 * - K8S: Real K8s operations via K8sClientService
 */
@Injectable()
export class HostControllerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HostControllerService.name);
  private readonly config: HostControllerConfig;
  private cleanupSweepTimer?: ReturnType<typeof setInterval>;

  private static readonly OUTPUT_ARTIFACT_CONTENT_TYPE = 'application/json';

  constructor(
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
    private readonly hostJobs: HostJobsRepository,
    private readonly storage: StorageService,
    private readonly signer: ReceiptSigner,
    private readonly metrics: ApiMetricsService,
    @Optional() private readonly k8sClient?: K8sClientService,
  ) {
    this.config = this.loadConfig();
  }

  async onModuleInit() {
    const k8sAvailable = this.k8sClient?.isAvailable() ?? false;

    this.logger.log({
      msg: 'HostControllerService initialized',
      namespace: this.config.namespace,
      dryRun: this.config.dryRun,
      k8sAvailable,
      maxConcurrentJobs: this.config.maxConcurrentJobs,
    });

    if (this.config.dryRun) {
      this.logger.warn(
        'HostController running in DRY RUN mode - no Kubernetes operations will be performed',
      );
    } else if (!k8sAvailable) {
      this.logger.warn(
        'HostController: K8s client not available. Jobs will fail until K8s is connected.',
      );
    }
    if (!this.outputsArtifactRequired()) {
      this.logger.warn(
        'HostController output artifact persistence is optional (HOST_CONTROLLER_OUTPUTS_ARTIFACT_REQUIRED=false)',
      );
    }

    const sweepIntervalMs = Number(
      this.configService.get('HOST_CONTROLLER_CLEANUP_SWEEP_INTERVAL_MS') ?? 60_000,
    );
    if (!this.config.dryRun && k8sAvailable && sweepIntervalMs > 0) {
      const batchSize = Number(
        this.configService.get('HOST_CONTROLLER_CLEANUP_SWEEP_BATCH_SIZE') ?? 25,
      );

      this.cleanupSweepTimer = setInterval(() => {
        this.sweepPendingCleanup(batchSize).catch((error) => {
          this.logger.error({ msg: 'Cleanup sweep failed', error });
        });
      }, sweepIntervalMs);

      this.cleanupSweepTimer.unref?.();
      this.logger.log({
        msg: 'HostController cleanup sweeper enabled',
        sweepIntervalMs,
        batchSize,
      });
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.cleanupSweepTimer) {
      clearInterval(this.cleanupSweepTimer);
      this.cleanupSweepTimer = undefined;
    }
  }

  /**
   * Check if the host controller can execute jobs.
   */
  isOperational(): boolean {
    return this.config.dryRun || (this.k8sClient?.isAvailable() ?? false);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Job Lifecycle
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create and start a Kubernetes job for helper execution.
   */
  async createJob(request: CreateJobRequest): Promise<CreateJobResponse> {
    const { spec } = request;
    const jobId = `job-${spec.runId.replace('run_', '')}`;

    this.logger.log({
      msg: 'Creating host job',
      jobId,
      runId: spec.runId,
      helperId: spec.helperId,
      profile: spec.profile,
      image: spec.image,
    });

    // Validate spec
    this.validateJobSpec(spec);

    const outputsArtifactKey = StorageService.generateOutputKey(
      spec.tenantId,
      spec.runId,
      '__structured__',
      'outputs.json',
    );

    const job = await this.hostJobs.getOrCreate({
      job_id: jobId,
      run_id: spec.runId,
      host_id: 'platform-default',
      status: 'pending',
      tenant_id: spec.tenantId,
      builder_tenant_id: spec.builderTenantId,
      helper_id: spec.helperId,
      helper_version: spec.helperVersion,
      profile: spec.profile,
      image: spec.image,
      outputs_artifact_bucket: this.storage.bucket,
      outputs_artifact_key: outputsArtifactKey,
      outputs_artifact_content_type: HostControllerService.OUTPUT_ARTIFACT_CONTENT_TYPE,
    });

    // Backfill artifact fields for jobs created before V12.
    if (!job.outputs_artifact_key || !job.outputs_artifact_bucket) {
      await this.hostJobs.update(jobId, {
        outputs_artifact_bucket: this.storage.bucket,
        outputs_artifact_key: outputsArtifactKey,
        outputs_artifact_content_type: HostControllerService.OUTPUT_ARTIFACT_CONTENT_TYPE,
      });
    }

    // Defensive idempotency: refuse to reuse an existing job ID with a mismatched spec.
    const mismatches: Record<string, { existing: unknown; requested: unknown }> = {};
    if (job.run_id !== spec.runId)
      mismatches.run_id = { existing: job.run_id, requested: spec.runId };
    if (job.tenant_id && job.tenant_id !== spec.tenantId)
      mismatches.tenant_id = { existing: job.tenant_id, requested: spec.tenantId };
    if (job.builder_tenant_id && job.builder_tenant_id !== spec.builderTenantId) {
      mismatches.builder_tenant_id = {
        existing: job.builder_tenant_id,
        requested: spec.builderTenantId,
      };
    }
    if (job.helper_id && job.helper_id !== spec.helperId)
      mismatches.helper_id = { existing: job.helper_id, requested: spec.helperId };
    if (job.helper_version && job.helper_version !== spec.helperVersion) {
      mismatches.helper_version = { existing: job.helper_version, requested: spec.helperVersion };
    }
    if (job.profile && job.profile !== spec.profile)
      mismatches.profile = { existing: job.profile, requested: spec.profile };
    if (job.image && job.image !== spec.image)
      mismatches.image = { existing: job.image, requested: spec.image };

    if (Object.keys(mismatches).length > 0) {
      throw new BadRequestException({
        code: 'HOST_JOB_SPEC_MISMATCH',
        message: 'Job already exists with a different spec; refusing to reuse jobId',
        jobId,
        mismatches,
      });
    }

    // Idempotency: if the job is already terminal, do not (re)create K8s resources.
    if (job.status === 'succeeded' || job.status === 'failed' || job.status === 'cancelled') {
      const k8sMetadata: K8sJobMetadata = {
        jobName: job.k8s_job_name ?? jobId,
        namespace: job.k8s_namespace ?? this.config.namespace,
        createdAt: job.created_at.toISOString(),
        labels: {
          'temir.run-id': spec.runId,
          'temir.helper-id': spec.helperId,
        },
      };

      return {
        jobId,
        runId: spec.runId,
        k8sMetadata,
        status: {
          phase: 'pending',
          jobId,
          runId: spec.runId,
          startedAt: job.started_at?.toISOString() ?? undefined,
        },
      };
    }

    // Idempotency: if K8s metadata already exists, avoid recreating resources on Temporal retries.
    // (We will reconcile status via getJobStatus polling.)
    if (job.k8s_job_name || job.k8s_job_uid || job.k8s_namespace) {
      const k8sMetadata: K8sJobMetadata = {
        jobName: job.k8s_job_name ?? jobId,
        namespace: job.k8s_namespace ?? this.config.namespace,
        createdAt: job.created_at.toISOString(),
        labels: {
          'temir.run-id': spec.runId,
          'temir.helper-id': spec.helperId,
        },
      };

      return {
        jobId,
        runId: spec.runId,
        k8sMetadata,
        status: {
          phase: job.status === 'running' ? 'running' : 'pending',
          jobId,
          runId: spec.runId,
          startedAt: job.started_at?.toISOString(),
        },
      };
    }

    await this.assertRunnerCapacityOrThrow();

    // Create the job in Kubernetes (or simulate in dry-run mode).
    const k8sMetadata = await this.applyK8sJob(jobId, spec);

    await this.hostJobs.update(jobId, {
      k8s_job_name: k8sMetadata.jobName,
      k8s_namespace: k8sMetadata.namespace,
      k8s_job_uid: k8sMetadata.uid ?? null,
    });

    // Emit creation event
    this.emitJobEvent({
      type: 'created',
      jobId,
      runId: spec.runId,
      timestamp: new Date().toISOString(),
    });

    const status = {
      phase: 'pending' as const,
      jobId,
      runId: spec.runId,
      startedAt: k8sMetadata.createdAt,
    };

    return {
      jobId,
      runId: spec.runId,
      k8sMetadata,
      status,
    };
  }

  /**
   * Get the current status of a job.
   */
  async getJobStatus(
    jobId: string,
  ): Promise<
    | { phase: 'pending' | 'running'; jobId: string; runId: string; startedAt?: string }
    | JobCompletionResult
  > {
    const job = await this.hostJobs.findByJobId(jobId);
    if (!job) {
      throw new BadRequestException(`Job ${jobId} not found`);
    }

    const runId = job.run_id;

    if (this.config.dryRun) {
      // In dry-run mode, simulate completion after a short delay and persist the result.
      if (job.status === 'succeeded' || job.status === 'failed') {
        await this.tryCleanup(job);
        return this.toCompletionResult(job);
      }

      const startedAt = job.started_at ?? job.created_at;
      const elapsedMs = Date.now() - startedAt.getTime();
      const profile = (job.profile as HostProfile | null) ?? 'container_small';
      const timeoutMs = (RESOURCE_PROFILES[profile]?.timeoutSeconds ?? 60) * 1000;

      if (elapsedMs > Math.min(timeoutMs, 5000)) {
        const platformCostMinor = this.computePlatformCost(profile, elapsedMs);
        const outputs = {
          message: `Simulated completion for ${job.helper_id ?? 'unknown'}`,
          dryRun: true,
        };

        await this.hostJobs.update(jobId, {
          status: 'succeeded',
          started_at: startedAt,
          completed_at: new Date(),
          duration_ms: elapsedMs,
          platform_cost_minor: platformCostMinor,
          outputs,
        });

        const updated = await this.hostJobs.findByJobId(jobId);
        if (!updated) throw new BadRequestException(`Job ${jobId} not found`);
        return this.toCompletionResult(updated);
      }

      return { phase: 'running', jobId, runId, startedAt: startedAt.toISOString() };
    }

    // Idempotent completion: once terminal, serve from persisted state (and opportunistically retry cleanup).
    if (job.status === 'succeeded' || job.status === 'failed') {
      await this.tryCleanup(job);
      return this.toCompletionResult(job);
    }

    if (job.status === 'cancelled') {
      await this.tryCleanup(job);
      const durationMs = this.asNonNegativeNumber(job.duration_ms, 0);
      const platformCostMinor = this.asNonNegativeNumber(job.platform_cost_minor, 0);
      return {
        runId,
        phase: 'failed',
        error: {
          reason: 'cancelled',
          message: 'Job was cancelled',
          retryable: true,
        },
        durationMs,
        platformCostMinor,
      };
    }

    if (!this.k8sClient?.isAvailable()) {
      throw new BadRequestException(
        'K8s client is not available. Enable K8s with K8S_ENABLED=true or use HOST_CONTROLLER_DRY_RUN=true for testing.',
      );
    }

    const status = await this.k8sClient.getJobStatus(jobId);
    const startedAt = status.startTime ?? job.started_at?.toISOString();

    // Update K8s observations opportunistically (idempotent).
    await this.hostJobs.update(jobId, {
      status: status.phase === 'running' ? 'running' : job.status,
      k8s_pod_name: status.podName ?? job.k8s_pod_name,
      k8s_node_name: status.nodeName ?? job.k8s_node_name,
      started_at: status.startTime ? new Date(status.startTime) : job.started_at,
    });

    if (status.phase === 'pending') {
      return { phase: 'pending', jobId, runId, startedAt };
    }

    if (status.phase === 'running' || status.phase === 'unknown') {
      return { phase: 'running', jobId, runId, startedAt };
    }

    try {
      if (status.phase === 'succeeded') {
        return await this.finalizeSucceededJob(jobId, runId, status);
      }

      // status.phase === 'failed'
      return await this.finalizeFailedJob(jobId, runId, status);
    } catch (error) {
      this.logger.error({ msg: 'Failed to translate K8s job status', jobId, runId, error });
      throw error;
    }
  }

  /**
   * Cancel a running job.
   */
  async cancelJob(jobId: string): Promise<void> {
    const job = await this.hostJobs.findByJobId(jobId);

    this.logger.log({
      msg: 'Cancelling job',
      jobId,
      runId: job?.run_id,
    });

    if (!this.config.dryRun) {
      // Delete the Kubernetes job
      await this.deleteK8sJob(jobId, job?.run_id);
    }

    if (job && job.status !== 'cancelled') {
      await this.hostJobs.update(jobId, {
        status: 'cancelled',
        completed_at: new Date(),
        error_message: 'cancelled',
        error_details: { reason: 'cancelled', message: 'Job was cancelled', retryable: true },
      });
    }

    this.emitJobEvent({
      type: 'cancelled',
      jobId,
      runId: job?.run_id ?? 'unknown',
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Report job completion (called by the job itself or a watcher).
   */
  async reportCompletion(
    jobId: string,
    result: {
      success: boolean;
      outputs?: Record<string, unknown>;
      error?: { reason: string; message: string; exitCode?: number };
      resourceUsage?: ResourceUsage;
    },
  ): Promise<JobCompletionResult> {
    const job = await this.hostJobs.findByJobId(jobId);
    if (!job) {
      throw new BadRequestException(`Job ${jobId} not found`);
    }

    // Idempotency: if already terminal, return persisted result.
    if (job.status === 'succeeded' || job.status === 'failed') {
      await this.tryCleanup(job);
      return this.toCompletionResult(job);
    }

    const now = new Date();
    const startedAt = job.started_at ?? job.created_at;
    const durationMs = Math.max(0, now.getTime() - startedAt.getTime());
    const profile = (job.profile as HostProfile | null) ?? 'container_small';
    const platformCostMinor = this.computePlatformCost(profile, durationMs, result.resourceUsage);

    if (result.success) {
      if (!result.outputs) {
        throw new BadRequestException('Successful completion must include outputs');
      }

      const artifactKey =
        job.outputs_artifact_key ??
        StorageService.generateOutputKey(
          job.tenant_id ?? 'unknown',
          job.run_id,
          '__structured__',
          'outputs.json',
        );

      let artifact:
        | {
            bucket: string;
            key: string;
            contentType: string;
            sizeBytes: number;
            sha256: string;
            signature: { alg: string; kid: string; jws: string };
          }
        | null = null;
      try {
        artifact = await this.persistSignedOutputsArtifact({
          jobId,
          runId: job.run_id,
          outputs: result.outputs,
          artifactKey,
        });
      } catch (error) {
        this.metrics.recordHostArtifactPersistFailure(this.outputsArtifactRequired());
        if (this.outputsArtifactRequired()) {
          throw error;
        }
        this.logger.warn({
          msg: 'Outputs artifact persistence failed; continuing without artifact',
          jobId,
          runId: job.run_id,
          error: error instanceof Error ? error.message : String(error),
        });
      }

      const updated = await this.hostJobs.update(jobId, {
        status: 'succeeded',
        started_at: job.started_at ?? startedAt,
        completed_at: now,
        duration_ms: durationMs,
        platform_cost_minor: platformCostMinor,
        outputs: result.outputs,
        resource_usage: result.resourceUsage ?? job.resource_usage,
        outputs_artifact_bucket: artifact?.bucket ?? null,
        outputs_artifact_key: artifact?.key ?? null,
        outputs_artifact_content_type: artifact?.contentType ?? null,
        outputs_artifact_size_bytes: artifact?.sizeBytes ?? null,
        outputs_artifact_sha256: artifact?.sha256 ?? null,
        outputs_artifact_signature_alg: artifact?.signature.alg ?? null,
        outputs_artifact_signature_kid: artifact?.signature.kid ?? null,
        outputs_artifact_signature_jws: artifact?.signature.jws ?? null,
        exit_code: 0,
        error_message: null,
        error_details: null,
      });

      const finalRow = updated ?? (await this.hostJobs.findByJobId(jobId));
      if (!finalRow) throw new BadRequestException(`Job ${jobId} not found`);

      await this.tryCleanup(finalRow);
      const completionResult = this.toCompletionResult(finalRow);

      this.emitJobEvent({
        type: 'completed',
        jobId,
        runId: finalRow.run_id,
        result: completionResult,
        timestamp: new Date().toISOString(),
      });
      this.metrics.recordHostJobTerminal(completionResult, 'callback');

      return completionResult;
    }

    const error = result.error ?? {
      reason: 'execution_error',
      message: 'Job reported failure',
    };

    const retryable =
      error.reason === 'timeout' ||
      error.reason === 'host_controller_timeout' ||
      error.reason === 'artifact_upload_failed';

    const updated = await this.hostJobs.update(jobId, {
      status: 'failed',
      started_at: job.started_at ?? startedAt,
      completed_at: now,
      duration_ms: durationMs,
      platform_cost_minor: platformCostMinor,
      exit_code: error.exitCode ?? null,
      error_message: error.message,
      error_details: { ...error, retryable },
      resource_usage: result.resourceUsage ?? job.resource_usage,
    });

    const finalRow = updated ?? (await this.hostJobs.findByJobId(jobId));
    if (!finalRow) throw new BadRequestException(`Job ${jobId} not found`);

    await this.tryCleanup(finalRow);
    const completionResult = this.toCompletionResult(finalRow);

    this.emitJobEvent({
      type: 'completed',
      jobId,
      runId: finalRow.run_id,
      result: completionResult,
      timestamp: new Date().toISOString(),
    });
    this.metrics.recordHostJobTerminal(completionResult, 'callback');

    return completionResult;
  }

  /**
   * List jobs matching a filter.
   */
  async listJobs(
    filter: JobFilter,
  ): Promise<Array<{ jobId: string; runId: string; status: string }>> {
    const rows = await this.hostJobs.list({
      tenantId: filter.tenantId,
      helperId: filter.helperId,
      status: filter.status,
      limit: filter.limit,
    });

    return rows.map((row) => ({
      jobId: row.job_id,
      runId: row.run_id,
      status: row.status,
    }));
  }

  private async finalizeSucceededJob(
    jobId: string,
    runId: string,
    status: K8sJobStatus,
  ): Promise<JobCompletionResult> {
    const job = await this.hostJobs.findByJobId(jobId);
    if (!job) {
      throw new BadRequestException(`Job ${jobId} not found`);
    }

    // Fast path: already persisted.
    if (
      job.status === 'succeeded' &&
      job.outputs &&
      job.outputs_artifact_signature_jws &&
      job.outputs_artifact_sha256
    ) {
      await this.tryCleanup(job);
      return this.toCompletionResult(job);
    }

    const profile =
      (job.profile as HostProfile | null) ??
      (status.labels?.['temir.profile'] as HostProfile | undefined) ??
      null;
    if (!profile || !RESOURCE_PROFILES[profile]) {
      throw new BadRequestException(`Job ${jobId} is missing a valid profile`);
    }

    const startedAt = status.startTime
      ? new Date(status.startTime)
      : (job.started_at ?? job.created_at);
    const completedAt = status.completionTime ? new Date(status.completionTime) : new Date();
    const durationMs = Math.max(0, completedAt.getTime() - startedAt.getTime());
    const platformCostMinor = this.computePlatformCost(profile, durationMs);

    const getExceptionCode = (error: unknown): string | undefined => {
      if (!(error instanceof BadRequestException)) return undefined;
      const response = error.getResponse() as unknown;
      if (typeof response === 'object' && response && 'code' in response) {
        const code = (response as { code?: unknown }).code;
        return typeof code === 'string' ? code : undefined;
      }
      return undefined;
    };

    const getExceptionMessage = (error: unknown): string => {
      if (error instanceof BadRequestException) {
        const response = error.getResponse() as unknown;
        if (typeof response === 'string') return response;
        if (typeof response === 'object' && response && 'message' in response) {
          const msg = (response as { message?: unknown }).message;
          if (typeof msg === 'string') return msg;
          if (Array.isArray(msg)) return msg.filter((v) => typeof v === 'string').join('; ');
        }
      }
      return error instanceof Error ? error.message : String(error);
    };

    let outputs: Record<string, unknown>;
    try {
      outputs =
        job.outputs && typeof job.outputs === 'object' && !Array.isArray(job.outputs)
          ? (job.outputs as Record<string, unknown>)
          : await this.getJobOutputs(jobId);
    } catch (error) {
      const code = getExceptionCode(error);
      const message = getExceptionMessage(error);
      const reason =
        code === 'RUNNER_OUTPUTS_MISSING' ? 'runner_outputs_missing' : 'host_controller_error';
      const retryable = reason !== 'runner_outputs_missing';

      await this.hostJobs.update(jobId, {
        status: 'failed',
        started_at: startedAt,
        completed_at: completedAt,
        duration_ms: durationMs,
        platform_cost_minor: platformCostMinor,
        exit_code: status.exitCode ?? null,
        error_message: message,
        error_details: { reason, message, exitCode: status.exitCode, retryable },
        outputs: null,
      });

      const failedRow = await this.hostJobs.findByJobId(jobId);
      if (!failedRow) throw error;

      await this.tryCleanup(failedRow);
      const completionResult = this.toCompletionResult(failedRow);
      this.metrics.recordHostJobTerminal(completionResult, 'poll');
      return completionResult;
    }

    const artifactKey =
      job.outputs_artifact_key ??
      StorageService.generateOutputKey(
        job.tenant_id ?? 'unknown',
        runId,
        '__structured__',
        'outputs.json',
      );

    let artifact: {
      bucket: string;
      key: string;
      contentType: string;
      sizeBytes: number;
      sha256: string;
      signature: { alg: string; kid: string; jws: string };
    };
    try {
      artifact =
        job.outputs_artifact_signature_jws &&
        job.outputs_artifact_sha256 &&
        job.outputs_artifact_size_bytes != null
          ? {
              bucket: job.outputs_artifact_bucket ?? this.storage.bucket,
              key: artifactKey,
              contentType:
                job.outputs_artifact_content_type ??
                HostControllerService.OUTPUT_ARTIFACT_CONTENT_TYPE,
              sizeBytes: Number(job.outputs_artifact_size_bytes),
              sha256: job.outputs_artifact_sha256,
              signature: {
                alg: job.outputs_artifact_signature_alg ?? 'EdDSA',
                kid: job.outputs_artifact_signature_kid ?? 'unknown',
                jws: job.outputs_artifact_signature_jws,
              },
            }
          : await this.persistSignedOutputsArtifact({
              jobId,
              runId,
              outputs,
              artifactKey,
            });
    } catch (error) {
      const code = getExceptionCode(error);
      const message = getExceptionMessage(error);
      const reason =
        code === 'OUTPUT_ARTIFACT_TOO_LARGE' ? 'outputs_too_large' : 'artifact_persist_failed';
      const retryable = reason === 'artifact_persist_failed';
      this.metrics.recordHostArtifactPersistFailure(this.outputsArtifactRequired());

      if (!this.outputsArtifactRequired() && reason === 'artifact_persist_failed') {
        this.logger.warn({
          msg: 'Outputs artifact persistence failed; continuing without artifact',
          jobId,
          runId,
          error: message,
        });

        const updated = await this.hostJobs.update(jobId, {
          status: 'succeeded',
          started_at: startedAt,
          completed_at: completedAt,
          duration_ms: durationMs,
          platform_cost_minor: platformCostMinor,
          outputs,
          k8s_pod_name: status.podName ?? job.k8s_pod_name,
          k8s_node_name: status.nodeName ?? job.k8s_node_name,
          exit_code: 0,
          error_message: null,
          error_details: null,
          outputs_artifact_bucket: null,
          outputs_artifact_key: null,
          outputs_artifact_content_type: null,
          outputs_artifact_size_bytes: null,
          outputs_artifact_sha256: null,
          outputs_artifact_signature_alg: null,
          outputs_artifact_signature_kid: null,
          outputs_artifact_signature_jws: null,
        });

        const finalRow = updated ?? (await this.hostJobs.findByJobId(jobId));
        if (!finalRow) throw error;

        await this.tryCleanup(finalRow);
        const completionResult = this.toCompletionResult(finalRow);
        this.metrics.recordHostJobTerminal(completionResult, 'poll');
        return completionResult;
      }

      await this.hostJobs.update(jobId, {
        status: 'failed',
        started_at: startedAt,
        completed_at: completedAt,
        duration_ms: durationMs,
        platform_cost_minor: platformCostMinor,
        exit_code: status.exitCode ?? null,
        error_message: message,
        error_details: { reason, message, exitCode: status.exitCode, retryable },
        outputs: null,
      });

      const failedRow = await this.hostJobs.findByJobId(jobId);
      if (!failedRow) throw error;

      await this.tryCleanup(failedRow);
      const completionResult = this.toCompletionResult(failedRow);
      this.metrics.recordHostJobTerminal(completionResult, 'poll');
      return completionResult;
    }

    const updated = await this.hostJobs.update(jobId, {
      status: 'succeeded',
      started_at: startedAt,
      completed_at: completedAt,
      duration_ms: durationMs,
      platform_cost_minor: platformCostMinor,
      outputs,
      k8s_pod_name: status.podName ?? job.k8s_pod_name,
      k8s_node_name: status.nodeName ?? job.k8s_node_name,
      exit_code: 0,
      error_message: null,
      error_details: null,
      outputs_artifact_bucket: artifact.bucket,
      outputs_artifact_key: artifact.key,
      outputs_artifact_content_type: artifact.contentType,
      outputs_artifact_size_bytes: artifact.sizeBytes,
      outputs_artifact_sha256: artifact.sha256,
      outputs_artifact_signature_alg: artifact.signature.alg,
      outputs_artifact_signature_kid: artifact.signature.kid,
      outputs_artifact_signature_jws: artifact.signature.jws,
    });

    const finalRow = updated ?? (await this.hostJobs.findByJobId(jobId));
    if (!finalRow) {
      throw new BadRequestException(`Job ${jobId} not found`);
    }

    await this.tryCleanup(finalRow);
    const completionResult = this.toCompletionResult(finalRow);
    this.metrics.recordHostJobTerminal(completionResult, 'poll');
    return completionResult;
  }

  private async finalizeFailedJob(
    jobId: string,
    runId: string,
    status: K8sJobStatus,
  ): Promise<JobCompletionResult> {
    const job = await this.hostJobs.findByJobId(jobId);
    if (!job) {
      throw new BadRequestException(`Job ${jobId} not found`);
    }

    // Fast path: already persisted.
    if (job.status === 'failed' && job.error_details) {
      await this.tryCleanup(job);
      return this.toCompletionResult(job);
    }

    const startedAt = status.startTime
      ? new Date(status.startTime)
      : (job.started_at ?? job.created_at);
    const completedAt = status.completionTime ? new Date(status.completionTime) : new Date();
    const durationMs = Math.max(0, completedAt.getTime() - startedAt.getTime());

    const profile =
      (job.profile as HostProfile | null) ??
      (status.labels?.['temir.profile'] as HostProfile | undefined) ??
      null;
    const platformCostMinor =
      profile && RESOURCE_PROFILES[profile] ? this.computePlatformCost(profile, durationMs) : 0;

    const message = status.terminationMessage ?? 'Job failed without an error message';
    const retryable =
      message.toLowerCase().includes('deadline') ||
      message.toLowerCase().includes('timeout') ||
      message.toLowerCase().includes('temporarily');

    const errorDetails = {
      reason: status.terminationMessage ? 'execution_error' : 'unknown_error',
      message,
      exitCode: status.exitCode,
      retryable,
    };

    const updated = await this.hostJobs.update(jobId, {
      status: 'failed',
      started_at: startedAt,
      completed_at: completedAt,
      duration_ms: durationMs,
      platform_cost_minor: platformCostMinor,
      exit_code: status.exitCode ?? null,
      error_message: message,
      error_details: errorDetails,
      k8s_pod_name: status.podName ?? job.k8s_pod_name,
      k8s_node_name: status.nodeName ?? job.k8s_node_name,
      outputs: null,
    });

    const finalRow = updated ?? (await this.hostJobs.findByJobId(jobId));
    if (!finalRow) {
      throw new BadRequestException(`Job ${jobId} not found`);
    }

    await this.tryCleanup(finalRow);
    const completionResult = this.toCompletionResult(finalRow);
    this.metrics.recordHostJobTerminal(completionResult, 'poll');
    return completionResult;
  }

  private async sweepPendingCleanup(batchSize: number): Promise<void> {
    const jobs = await this.hostJobs.findCleanupPending(batchSize);
    if (jobs.length === 0) return;

    for (const job of jobs) {
      await this.tryCleanup(job);
    }
  }

  private async tryCleanup(job: HostJobRow): Promise<void> {
    if (job.cleanup_completed_at) return;

    const startedAt = job.cleanup_started_at ?? new Date();
    if (!job.cleanup_started_at) {
      await this.hostJobs.update(job.job_id, { cleanup_started_at: startedAt });
    }

    if (this.config.dryRun) {
      await this.hostJobs.update(job.job_id, {
        cleanup_completed_at: new Date(),
        cleanup_error: null,
      });
      return;
    }

    if (!this.k8sClient?.isAvailable()) {
      return;
    }

    try {
      await this.k8sClient.cleanupRunResources(job.run_id);
      await this.hostJobs.update(job.job_id, {
        cleanup_completed_at: new Date(),
        cleanup_error: null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.hostJobs.update(job.job_id, { cleanup_error: message });
    }
  }

  private toCompletionResult(job: HostJobRow): JobCompletionResult {
    const durationMs = this.asNonNegativeNumber(job.duration_ms, 0);
    const platformCostMinor = this.asNonNegativeNumber(job.platform_cost_minor, 0);
    const resourceUsage = this.normalizeResourceUsage(job.resource_usage);

    if (job.status === 'succeeded') {
      const outputs =
        job.outputs && typeof job.outputs === 'object' && !Array.isArray(job.outputs)
          ? (job.outputs as Record<string, unknown>)
          : undefined;

      return {
        runId: job.run_id,
        phase: 'succeeded',
        outputs,
        durationMs,
        platformCostMinor,
        resourceUsage,
      };
    }

    const errorDetails = (job.error_details as any) ?? null;
    const reason =
      typeof errorDetails?.reason === 'string' ? errorDetails.reason : 'execution_error';
    const message =
      typeof errorDetails?.message === 'string'
        ? errorDetails.message
        : (job.error_message ?? 'Job failed');
    const exitCode =
      typeof errorDetails?.exitCode === 'number'
        ? errorDetails.exitCode
        : (job.exit_code ?? undefined);
    const retryable = typeof errorDetails?.retryable === 'boolean' ? errorDetails.retryable : false;

    return {
      runId: job.run_id,
      phase: 'failed',
      error: { reason, message, exitCode, retryable },
      durationMs,
      platformCostMinor,
    };
  }

  private asNonNegativeNumber(value: unknown, fallback: number): number {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      return value;
    }
    if (typeof value === 'string') {
      const parsed = Number(value);
      if (Number.isFinite(parsed) && parsed >= 0) {
        return parsed;
      }
    }
    return fallback;
  }

  private optionalNonNegativeNumber(value: unknown): number | undefined {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      return value;
    }
    if (typeof value === 'string') {
      const parsed = Number(value);
      if (Number.isFinite(parsed) && parsed >= 0) {
        return parsed;
      }
    }
    return undefined;
  }

  private normalizeResourceUsage(raw: unknown): ResourceUsage | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return undefined;
    }

    const value = raw as Record<string, unknown>;
    const cpuSecondsUsed = this.optionalNonNegativeNumber(
      value.cpuSecondsUsed ?? value.cpu_seconds_used,
    );
    const memoryMbSecondsUsed = this.optionalNonNegativeNumber(
      value.memoryMbSecondsUsed ?? value.memory_mb_seconds_used,
    );

    // The worker contract requires both CPU and memory metrics when resourceUsage is present.
    if (cpuSecondsUsed == null || memoryMbSecondsUsed == null) {
      return undefined;
    }

    const resourceUsage: ResourceUsage = {
      cpuSecondsUsed,
      memoryMbSecondsUsed,
    };

    const gpuSecondsUsed = this.optionalNonNegativeNumber(
      value.gpuSecondsUsed ?? value.gpu_seconds_used,
    );
    if (gpuSecondsUsed != null) {
      resourceUsage.gpuSecondsUsed = gpuSecondsUsed;
    }

    const storageBytesRead = this.optionalNonNegativeNumber(
      value.storageBytesRead ?? value.storage_bytes_read,
    );
    if (storageBytesRead != null) {
      resourceUsage.storageBytesRead = storageBytesRead;
    }

    const storageBytesWritten = this.optionalNonNegativeNumber(
      value.storageBytesWritten ?? value.storage_bytes_written,
    );
    if (storageBytesWritten != null) {
      resourceUsage.storageBytesWritten = storageBytesWritten;
    }

    const networkBytesSent = this.optionalNonNegativeNumber(
      value.networkBytesSent ?? value.network_bytes_sent,
    );
    if (networkBytesSent != null) {
      resourceUsage.networkBytesSent = networkBytesSent;
    }

    const networkBytesReceived = this.optionalNonNegativeNumber(
      value.networkBytesReceived ?? value.network_bytes_received,
    );
    if (networkBytesReceived != null) {
      resourceUsage.networkBytesReceived = networkBytesReceived;
    }

    return resourceUsage;
  }

  private async persistSignedOutputsArtifact(args: {
    jobId: string;
    runId: string;
    outputs: Record<string, unknown>;
    artifactKey: string;
  }): Promise<{
    bucket: string;
    key: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    signature: { alg: string; kid: string; jws: string };
  }> {
    const maxBytes = Number(
      this.configService.get('HOST_CONTROLLER_OUTPUTS_ARTIFACT_MAX_BYTES') ?? 262_144,
    );
    const contentType = HostControllerService.OUTPUT_ARTIFACT_CONTENT_TYPE;

    const json = JSON.stringify(args.outputs);
    const buffer = Buffer.from(json, 'utf8');
    if (buffer.length > maxBytes) {
      throw new BadRequestException({
        code: 'OUTPUT_ARTIFACT_TOO_LARGE',
        message: `Outputs JSON exceeds maximum size (${buffer.length} > ${maxBytes} bytes)`,
      });
    }

    const sha256 = createHash('sha256').update(buffer).digest('hex');

    await this.storage.uploadBuffer(args.artifactKey, buffer, contentType);

    const manifestPayload = {
      schema: 'temir.output_artifact.v1',
      run_id: args.runId,
      job_id: args.jobId,
      bucket: this.storage.bucket,
      key: args.artifactKey,
      content_type: contentType,
      sha256,
      size_bytes: buffer.length,
      created_at: new Date().toISOString(),
    };

    const signature = await this.signer.sign(manifestPayload);

    return {
      bucket: this.storage.bucket,
      key: args.artifactKey,
      contentType,
      sizeBytes: buffer.length,
      sha256,
      signature,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Kubernetes Operations
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Apply a Kubernetes job (or simulate in dry-run mode).
   */
  private async applyK8sJob(
    jobId: string,
    spec: HostJobSpec,
  ): Promise<K8sJobMetadata & { uid?: string }> {
    const now = new Date().toISOString();

    // DRY RUN mode - simulate K8s operations
    if (this.config.dryRun) {
      this.logger.debug({
        msg: 'DRY RUN: Would create K8s job',
        jobId,
        runId: spec.runId,
        image: spec.image,
      });

      return {
        jobName: jobId,
        namespace: this.config.namespace,
        createdAt: now,
        uid: undefined,
        labels: {
          'temir.run-id': spec.runId,
          'temir.helper-id': spec.helperId,
        },
      };
    }

    // K8s mode - use the K8s client
    if (!this.k8sClient?.isAvailable()) {
      throw new BadRequestException(
        'K8s client is not available. Enable K8s with K8S_ENABLED=true or use HOST_CONTROLLER_DRY_RUN=true for testing.',
      );
    }

    try {
      // Create run token secret
      await this.k8sClient.createRunTokenSecret(spec.runId, spec.runToken);

      // Create inputs ConfigMap
      await this.k8sClient.createInputsConfigMap(spec.runId, spec.inputs);

      // Create the K8s job
      const result = await this.k8sClient.createJob(jobId, spec);

      return {
        jobName: result.jobName,
        namespace: result.namespace,
        createdAt: result.createdAt,
        uid: result.uid,
        labels: {
          'temir.run-id': spec.runId,
          'temir.helper-id': spec.helperId,
        },
      };
    } catch (error) {
      // Best-effort cleanup when job creation fails (e.g., capacity/quota issues).
      // Prevent leaking per-run secrets/configmaps when Temporal retries.
      try {
        await this.k8sClient.cleanupRunResources(spec.runId);
      } catch (cleanupError) {
        this.logger.warn({
          msg: 'Failed to cleanup run resources after job creation failure',
          runId: spec.runId,
          cleanupError,
        });
      }
      throw error;
    }
  }

  private async assertRunnerCapacityOrThrow(): Promise<void> {
    if (this.config.dryRun) return;
    if (!this.k8sClient?.isAvailable()) return;

    // Allow disabling capacity checks (not recommended for production).
    if (!Number.isFinite(this.config.maxConcurrentJobs) || this.config.maxConcurrentJobs <= 0) {
      return;
    }

    const counts = await this.k8sClient.getRunnerPodCounts();
    if (counts.active < this.config.maxConcurrentJobs) return;

    throw new HttpException(
      {
        code: 'RUNNER_CAPACITY_EXCEEDED',
        message: 'Runner capacity exceeded; retry later',
        maxConcurrentJobs: this.config.maxConcurrentJobs,
        runnerPods: counts,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  /**
   * Delete a Kubernetes job and cleanup resources.
   */
  private async deleteK8sJob(jobId: string, runId?: string): Promise<void> {
    if (this.config.dryRun) {
      this.logger.debug({ msg: 'DRY RUN: Would delete K8s job', jobId });
      return;
    }

    if (!this.k8sClient?.isAvailable()) {
      this.logger.warn({ msg: 'K8s client not available for job deletion', jobId });
      return;
    }

    // Delete the job
    await this.k8sClient.deleteJob(jobId);

    // Cleanup run resources (secrets, configmaps)
    if (runId) {
      await this.k8sClient.cleanupRunResources(runId);
    }
  }

  /**
   * Poll K8s for job status and update internal tracking.
   */
  async pollJobStatus(jobId: string): Promise<JobCompletionResult | null> {
    try {
      const status = await this.getJobStatus(jobId);
      if (status.phase === 'succeeded' || status.phase === 'failed') {
        return status;
      }
      return null;
    } catch (error) {
      this.logger.error({ msg: 'Failed to poll job status', jobId, error });
      return null;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Cost Computation
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Compute platform cost for a job execution.
   */
  computePlatformCost(
    profile: HostProfile,
    durationMs: number,
    resourceUsage?: ResourceUsage,
  ): number {
    const config = RESOURCE_PROFILES[profile];
    if (!config) {
      this.logger.warn({ msg: 'Unknown profile, using default cost', profile });
      return Math.ceil((durationMs / 1000) * 0.01); // $0.01/sec default
    }

    const durationSeconds = Math.ceil(durationMs / 1000);

    // Base compute cost
    let costMinor = durationSeconds * config.costPerSecondMinor;

    // Additional costs based on actual usage (if available)
    if (resourceUsage) {
      // Extra CPU usage beyond profile
      // (placeholder - would need real metrics integration)
    }

    // Round up to whole cents
    return Math.ceil(costMinor);
  }

  /**
   * Estimate platform cost for a job before execution.
   */
  estimatePlatformCost(profile: HostProfile, maxDurationMs?: number): number {
    const config = RESOURCE_PROFILES[profile];
    if (!config) return 100; // $1.00 default estimate

    const durationSeconds = maxDurationMs ? Math.ceil(maxDurationMs / 1000) : config.timeoutSeconds;

    return Math.ceil(durationSeconds * config.costPerSecondMinor);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────────────────────────────────────

  private validateJobSpec(spec: HostJobSpec): void {
    if (!spec.runId || !spec.helperId || !spec.image) {
      throw new BadRequestException('Invalid job spec: missing required fields');
    }

    if (!RESOURCE_PROFILES[spec.profile]) {
      throw new BadRequestException(`Invalid profile: ${spec.profile}`);
    }
  }

  private loadConfig(): HostControllerConfig {
    return {
      namespace: this.configService.get('K8S_RUNNER_NAMESPACE') ?? 'temir-runners',
      registryUrl: this.configService.get('CONTAINER_REGISTRY_URL') ?? 'ghcr.io/temir',
      serviceAccount: this.configService.get('K8S_RUNNER_SERVICE_ACCOUNT') ?? 'temir-runner',
      toolProxyUrl: this.configService.get('TOOL_PROXY_URL') ?? 'http://localhost:4102/invoke',
      apiBaseUrl: this.configService.get('API_BASE_URL') ?? 'http://localhost:4000',
      resourceProfiles: RESOURCE_PROFILES,
      maxConcurrentJobs: Number(this.configService.get('MAX_CONCURRENT_JOBS') ?? 100),
      jobCleanupTtlSeconds: Number(this.configService.get('JOB_CLEANUP_TTL_SECONDS') ?? 300),
      dryRun: this.configService.get('HOST_CONTROLLER_DRY_RUN') === 'true',
    };
  }

  private emitJobEvent(event: JobEvent): void {
    this.eventEmitter.emit('host.job', event);
    this.logger.debug({ msg: 'Job event emitted', event });
  }

  private async getJobOutputs(jobId: string): Promise<Record<string, unknown>> {
    if (!this.k8sClient?.isAvailable()) {
      throw new BadRequestException('K8s client is not available');
    }

    const tailLines = Number(this.configService.get('K8S_RUNNER_LOG_TAIL_LINES') ?? 200);
    const logs = await this.k8sClient.getJobLogs(jobId, tailLines);
    const outputs = this.parseOutputsFromLogs(logs);

    if (!outputs) {
      throw new BadRequestException({
        code: 'RUNNER_OUTPUTS_MISSING',
        message:
          'Runner did not emit outputs. L2 containers must log outputs using TEMIR_OUTPUTS_JSON or TEMIR_OUTPUTS_BEGIN/END markers.',
      });
    }

    return outputs;
  }

  private parseOutputsFromLogs(logs: string): Record<string, unknown> | null {
    if (!logs) return null;

    // 1) Base64 payload: TEMIR_OUTPUTS_JSON=<base64>
    const b64Match = logs.match(/TEMIR_OUTPUTS_JSON=([A-Za-z0-9+/=]+)/);
    if (b64Match?.[1]) {
      try {
        const decoded = Buffer.from(b64Match[1], 'base64').toString('utf8');
        const parsed = JSON.parse(decoded) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // fall through
      }
    }

    // 2) Marker block:
    // TEMIR_OUTPUTS_BEGIN\n{...}\nTEMIR_OUTPUTS_END
    const begin = logs.lastIndexOf('TEMIR_OUTPUTS_BEGIN');
    if (begin >= 0) {
      const end = logs.indexOf('TEMIR_OUTPUTS_END', begin);
      if (end > begin) {
        const payload = logs.slice(begin + 'TEMIR_OUTPUTS_BEGIN'.length, end).trim();
        try {
          const parsed = JSON.parse(payload) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, unknown>;
          }
        } catch {
          // fall through
        }
      }
    }

    // 3) Fallback: last JSON object line.
    const lines = logs.trim().split('\n').reverse();
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) continue;
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // keep scanning
      }
    }

    return null;
  }

  private outputsArtifactRequired(): boolean {
    return (this.configService.get('HOST_CONTROLLER_OUTPUTS_ARTIFACT_REQUIRED') ?? 'true') !== 'false';
  }
}
