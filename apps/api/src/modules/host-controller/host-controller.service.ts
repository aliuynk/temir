import {
  Injectable,
  Logger,
  OnModuleInit,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { RESOURCE_PROFILES, type HostProfile, type HostJobSpec } from '@ac/schemas';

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
import { K8sClientService } from './k8s-client.service';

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
export class HostControllerService implements OnModuleInit {
  private readonly logger = new Logger(HostControllerService.name);
  private readonly config: HostControllerConfig;

  // In-memory job tracking (for MVP; production would use DB or K8s watch)
  private readonly pendingJobs = new Map<
    string,
    {
      spec: HostJobSpec;
      k8sMetadata: K8sJobMetadata;
      startedAt: Date;
      callbackUrl?: string;
    }
  >();

  constructor(
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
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
    const { spec, callbackUrl } = request;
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

    // Check concurrent job limit (dry-run only). In production, enforce concurrency via:
    // - Kubernetes ResourceQuota in the runners namespace
    // - Temporal task queue / worker concurrency
    if (this.config.dryRun && this.pendingJobs.size >= this.config.maxConcurrentJobs) {
      throw new BadRequestException({
        code: 'MAX_CONCURRENT_JOBS_EXCEEDED',
        message: `Maximum concurrent jobs (${this.config.maxConcurrentJobs}) exceeded`,
        currentJobs: this.pendingJobs.size,
      });
    }

    // Build Kubernetes job manifest
    const k8sJobManifest = this.buildK8sJobManifest(jobId, spec);

    // Create the job in Kubernetes (or simulate in dry-run mode)
    const k8sMetadata = await this.applyK8sJob(jobId, spec, k8sJobManifest);

    // Track the job
    this.pendingJobs.set(jobId, {
      spec,
      k8sMetadata,
      startedAt: new Date(),
      callbackUrl,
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
    const tracked = this.pendingJobs.get(jobId);

    if (this.config.dryRun) {
      if (!tracked) {
        throw new BadRequestException(`Job ${jobId} not found`);
      }
      // In dry-run mode, simulate job completion after timeout
      const elapsedMs = Date.now() - tracked.startedAt.getTime();
      const timeoutMs = (RESOURCE_PROFILES[tracked.spec.profile]?.timeoutSeconds ?? 60) * 1000;

      if (elapsedMs > Math.min(timeoutMs, 5000)) {
        // Simulate completion
        const result = this.simulateJobCompletion(jobId, tracked.spec, elapsedMs);
        this.pendingJobs.delete(jobId);
        return result;
      }
    }

    if (!this.k8sClient?.isAvailable()) {
      throw new BadRequestException(
        'K8s client is not available. Enable K8s with K8S_ENABLED=true or use HOST_CONTROLLER_DRY_RUN=true for testing.',
      );
    }

    const status = await this.k8sClient.getJobStatus(jobId);
    const labels = status.labels ?? {};
    const runId = labels['ac.run-id'] ?? tracked?.spec.runId;
    if (!runId) {
      throw new BadRequestException(`Job ${jobId} is missing ac.run-id label`);
    }

    const startedAt = status.startTime ?? tracked?.k8sMetadata.createdAt;

    if (status.phase === 'pending') {
      return { phase: 'pending', jobId, runId, startedAt };
    }

    if (status.phase === 'running' || status.phase === 'unknown') {
      return { phase: 'running', jobId, runId, startedAt };
    }

    const profile = (labels['ac.profile'] as HostProfile | undefined) ?? tracked?.spec.profile;
    if (!profile) {
      throw new BadRequestException(`Job ${jobId} is missing ac.profile label`);
    }

    const completionTime = status.completionTime ?? new Date().toISOString();
    const durationMs = startedAt
      ? new Date(completionTime).getTime() - new Date(startedAt).getTime()
      : 0;
    const platformCostMinor = this.computePlatformCost(profile, durationMs);

    try {
      if (status.phase === 'succeeded') {
        const outputs = await this.getJobOutputs(jobId);

        await this.k8sClient.cleanupRunResources(runId);

        return {
          runId,
          phase: 'succeeded',
          outputs,
          durationMs,
          platformCostMinor,
          resourceUsage: {
            cpuSecondsUsed: Math.ceil(durationMs / 1000),
            memoryMbSecondsUsed: Math.ceil((durationMs / 1000) * 256),
          },
        };
      }

      // status.phase === 'failed'
      await this.k8sClient.cleanupRunResources(runId);

      return {
        runId,
        phase: 'failed',
        error: {
          reason: status.terminationMessage ? 'execution_error' : 'unknown_error',
          message: status.terminationMessage ?? 'Job failed without error message',
          exitCode: status.exitCode,
          retryable: (status.terminationMessage ?? '').toLowerCase().includes('deadline')
            || (status.terminationMessage ?? '').toLowerCase().includes('timeout'),
        },
        durationMs,
        platformCostMinor,
      };
    } catch (error) {
      this.logger.error({ msg: 'Failed to translate K8s job status', jobId, runId, error });
      throw error;
    }
  }

  /**
   * Cancel a running job.
   */
  async cancelJob(jobId: string): Promise<void> {
    const tracked = this.pendingJobs.get(jobId);

    this.logger.log({
      msg: 'Cancelling job',
      jobId,
      runId: tracked?.spec.runId,
    });

    if (!this.config.dryRun) {
      // Delete the Kubernetes job
      const runId = tracked?.spec.runId ?? (await this.k8sClient?.getJobStatus(jobId))?.labels?.['ac.run-id'];
      await this.deleteK8sJob(jobId, runId);
    }

    this.pendingJobs.delete(jobId);

    this.emitJobEvent({
      type: 'cancelled',
      jobId,
      runId: tracked?.spec.runId ?? 'unknown',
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
    const tracked = this.pendingJobs.get(jobId);

    if (!tracked) {
      throw new BadRequestException(`Job ${jobId} not found or already completed`);
    }

    const durationMs = Date.now() - tracked.startedAt.getTime();
    const platformCostMinor = this.computePlatformCost(
      tracked.spec.profile,
      durationMs,
      result.resourceUsage,
    );

    const completionResult: JobCompletionResult = {
      runId: tracked.spec.runId,
      phase: result.success ? 'succeeded' : 'failed',
      outputs: result.outputs,
      error: result.error
        ? { ...result.error, retryable: result.error.reason === 'timeout' }
        : undefined,
      durationMs,
      platformCostMinor,
      resourceUsage: result.resourceUsage,
    };

    this.pendingJobs.delete(jobId);

    this.emitJobEvent({
      type: 'completed',
      jobId,
      runId: tracked.spec.runId,
      result: completionResult,
      timestamp: new Date().toISOString(),
    });

    // Notify callback if configured
    if (tracked.callbackUrl) {
      this.notifyCallback(tracked.callbackUrl, completionResult).catch((err) => {
        this.logger.error({ msg: 'Failed to notify callback', err, jobId });
      });
    }

    return completionResult;
  }

  /**
   * List jobs matching a filter.
   */
  async listJobs(filter: JobFilter): Promise<Array<{ jobId: string; spec: HostJobSpec; status: string }>> {
    const results: Array<{ jobId: string; spec: HostJobSpec; status: string }> = [];

    for (const [jobId, tracked] of this.pendingJobs) {
      if (filter.tenantId && tracked.spec.tenantId !== filter.tenantId) continue;
      if (filter.helperId && tracked.spec.helperId !== filter.helperId) continue;

      results.push({
        jobId,
        spec: tracked.spec,
        status: 'running',
      });

      if (filter.limit && results.length >= filter.limit) break;
    }

    return results;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Kubernetes Operations
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Build a Kubernetes Job manifest from the spec.
   */
  private buildK8sJobManifest(
    jobId: string,
    spec: HostJobSpec,
  ): Record<string, unknown> {
    const resourceConfig = RESOURCE_PROFILES[spec.profile];
    const timeoutSeconds = spec.timeoutSeconds ?? resourceConfig.timeoutSeconds;

    return {
      apiVersion: 'batch/v1',
      kind: 'Job',
      metadata: {
        name: jobId,
        namespace: this.config.namespace,
        labels: {
          'app.kubernetes.io/name': 'ac-runner',
          'app.kubernetes.io/component': 'helper-job',
          'ac.run-id': spec.runId,
          'ac.helper-id': spec.helperId,
          'ac.tenant-id': spec.tenantId,
          'ac.builder-tenant-id': spec.builderTenantId,
          'ac.profile': spec.profile,
        },
      },
      spec: {
        ttlSecondsAfterFinished: this.config.jobCleanupTtlSeconds,
        activeDeadlineSeconds: timeoutSeconds,
        backoffLimit: 0,
        template: {
          metadata: {
            labels: {
              'ac.run-id': spec.runId,
              'ac.job-id': jobId,
            },
          },
          spec: {
            restartPolicy: 'Never',
            serviceAccountName: this.config.serviceAccount,
            securityContext: {
              runAsNonRoot: true,
              runAsUser: 1000,
              fsGroup: 1000,
            },
            containers: [
              {
                name: 'runner',
                image: spec.image,
                imagePullPolicy: spec.pullPolicy,
                resources: {
                  requests: {
                    cpu: resourceConfig.cpu,
                    memory: resourceConfig.memory,
                    ...(resourceConfig.gpu ? { 'nvidia.com/gpu': resourceConfig.gpu } : {}),
                  },
                  limits: {
                    cpu: resourceConfig.cpu,
                    memory: resourceConfig.memory,
                    ...(resourceConfig.gpu ? { 'nvidia.com/gpu': resourceConfig.gpu } : {}),
                  },
                },
                env: [
                  { name: 'AC_RUN_ID', value: spec.runId },
                  { name: 'AC_HELPER_ID', value: spec.helperId },
                  { name: 'AC_HELPER_VERSION', value: spec.helperVersion },
                  { name: 'AC_TENANT_ID', value: spec.tenantId },
                  { name: 'AC_TOOL_PROXY_URL', value: this.config.toolProxyUrl },
                  { name: 'AC_INPUTS', value: JSON.stringify(spec.inputs) },
                  {
                    name: 'AC_RUN_TOKEN',
                    valueFrom: {
                      secretKeyRef: {
                        name: `run-${spec.runId}-token`,
                        key: 'token',
                      },
                    },
                  },
                  ...(spec.env
                    ? Object.entries(spec.env).map(([name, value]) => ({ name, value }))
                    : []),
                ],
                ...(spec.entrypoint ? { command: spec.entrypoint } : {}),
                ...(spec.command ? { args: spec.command } : {}),
                volumeMounts: [
                  { name: 'outputs', mountPath: '/ac/outputs' },
                  ...(spec.secrets?.length
                    ? [{ name: 'secrets', mountPath: '/ac/secrets', readOnly: true }]
                    : []),
                ],
                securityContext: {
                  allowPrivilegeEscalation: false,
                  capabilities: { drop: ['ALL'] },
                  readOnlyRootFilesystem: true,
                },
              },
            ],
            volumes: [
              { name: 'outputs', emptyDir: {} },
              ...(spec.secrets?.length
                ? [
                    {
                      name: 'secrets',
                      secret: { secretName: `run-${spec.runId}-secrets` },
                    },
                  ]
                : []),
            ],
          },
        },
      },
    };
  }

  /**
   * Apply a Kubernetes job (or simulate in dry-run mode).
   */
  private async applyK8sJob(
    jobId: string,
    spec: HostJobSpec,
    _manifest: Record<string, unknown>,
  ): Promise<K8sJobMetadata> {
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
        labels: {
          'ac.run-id': spec.runId,
          'ac.helper-id': spec.helperId,
        },
      };
    }

    // K8s mode - use the K8s client
    if (!this.k8sClient?.isAvailable()) {
      throw new BadRequestException(
        'K8s client is not available. Enable K8s with K8S_ENABLED=true or use HOST_CONTROLLER_DRY_RUN=true for testing.',
      );
    }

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
      labels: {
        'ac.run-id': spec.runId,
        'ac.helper-id': spec.helperId,
      },
    };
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
    const tracked = this.pendingJobs.get(jobId);
    if (!tracked) return null;

    // In dry-run mode, simulate completion
    if (this.config.dryRun) {
      const elapsedMs = Date.now() - tracked.startedAt.getTime();
      const timeoutMs = (RESOURCE_PROFILES[tracked.spec.profile]?.timeoutSeconds ?? 60) * 1000;

      if (elapsedMs > Math.min(timeoutMs, 5000)) {
        const result = this.simulateJobCompletion(jobId, tracked.spec, elapsedMs);
        this.pendingJobs.delete(jobId);
        return result;
      }
      return null;
    }

    // Poll K8s for actual status
    if (!this.k8sClient?.isAvailable()) {
      return null;
    }

    try {
      const status = await this.k8sClient.getJobStatus(jobId);

      if (status.phase === 'succeeded') {
        const durationMs = status.completionTime && status.startTime
          ? new Date(status.completionTime).getTime() - new Date(status.startTime).getTime()
          : Date.now() - tracked.startedAt.getTime();

        const result = await this.reportCompletion(jobId, {
          success: true,
          outputs: {}, // Would need to retrieve from job output
          resourceUsage: {
            cpuSecondsUsed: Math.ceil(durationMs / 1000),
            memoryMbSecondsUsed: Math.ceil((durationMs / 1000) * 256),
          },
        });

        return result;
      }

      if (status.phase === 'failed') {
        const result = await this.reportCompletion(jobId, {
          success: false,
          error: {
            reason: status.terminationMessage ? 'execution_error' : 'unknown_error',
            message: status.terminationMessage ?? 'Job failed without error message',
            exitCode: status.exitCode,
          },
        });

        return result;
      }

      return null; // Still running or pending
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
      return Math.ceil(durationMs / 1000 * 0.01); // $0.01/sec default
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

    const durationSeconds = maxDurationMs
      ? Math.ceil(maxDurationMs / 1000)
      : config.timeoutSeconds;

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
      namespace: this.configService.get('K8S_RUNNER_NAMESPACE') ?? 'ac-runners',
      registryUrl: this.configService.get('CONTAINER_REGISTRY_URL') ?? 'ghcr.io/agent-commons',
      serviceAccount: this.configService.get('K8S_RUNNER_SERVICE_ACCOUNT') ?? 'ac-runner',
      toolProxyUrl:
        this.configService.get('TOOL_PROXY_URL') ??
        'http://tool-proxy.ac-system.svc.cluster.local:8080',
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

  private async notifyCallback(url: string, result: JobCompletionResult): Promise<void> {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(result),
    });

    if (!response.ok) {
      throw new Error(`Callback failed: ${response.status}`);
    }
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
          'Runner did not emit outputs. L2 containers must log outputs using AC_OUTPUTS_JSON or AC_OUTPUTS_BEGIN/END markers.',
      });
    }

    return outputs;
  }

  private parseOutputsFromLogs(logs: string): Record<string, unknown> | null {
    if (!logs) return null;

    // 1) Base64 payload: AC_OUTPUTS_JSON=<base64>
    const b64Match = logs.match(/AC_OUTPUTS_JSON=([A-Za-z0-9+/=]+)/);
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
    // AC_OUTPUTS_BEGIN\n{...}\nAC_OUTPUTS_END
    const begin = logs.lastIndexOf('AC_OUTPUTS_BEGIN');
    if (begin >= 0) {
      const end = logs.indexOf('AC_OUTPUTS_END', begin);
      if (end > begin) {
        const payload = logs.slice(begin + 'AC_OUTPUTS_BEGIN'.length, end).trim();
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

  private simulateJobCompletion(
    jobId: string,
    spec: HostJobSpec,
    durationMs: number,
  ): JobCompletionResult {
    const platformCostMinor = this.computePlatformCost(spec.profile, durationMs);

    return {
      runId: spec.runId,
      phase: 'succeeded',
      outputs: {
        message: `Simulated completion for ${spec.helperId}`,
        dryRun: true,
      },
      durationMs,
      platformCostMinor,
      resourceUsage: {
        cpuSecondsUsed: Math.ceil(durationMs / 1000),
        memoryMbSecondsUsed: Math.ceil((durationMs / 1000) * 256),
      },
    };
  }
}
