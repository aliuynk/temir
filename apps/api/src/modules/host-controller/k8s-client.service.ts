import { createHash } from 'node:crypto';

import * as k8s from '@kubernetes/client-node';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { HostJobSpec } from '@temir/schemas';
import { RESOURCE_PROFILES } from '@temir/schemas';

/**
 * K8s job creation result.
 */
export interface K8sJobResult {
  jobName: string;
  namespace: string;
  uid: string;
  createdAt: string;
}

/**
 * K8s job status from the API.
 */
export interface K8sJobStatus {
  jobName: string;
  namespace: string;
  labels?: Record<string, string>;
  phase: 'pending' | 'running' | 'succeeded' | 'failed' | 'unknown';
  startTime?: string;
  completionTime?: string;
  succeeded?: number;
  failed?: number;
  active?: number;
  conditions?: Array<{
    type: string;
    status: string;
    reason?: string;
    message?: string;
  }>;
  podName?: string;
  podPhase?: string;
  nodeName?: string;
  exitCode?: number;
  terminationMessage?: string;
}

export interface RunnerPodCounts {
  active: number;
  pending: number;
  running: number;
  unknown: number;
  succeeded: number;
  failed: number;
}

/**
 * K8sClientService provides low-level Kubernetes API access.
 *
 * Handles:
 * - Cluster authentication (in-cluster or kubeconfig)
 * - Job CRUD operations
 * - Secret and ConfigMap management
 * - Pod log retrieval
 */
@Injectable()
export class K8sClientService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(K8sClientService.name);
  private kc!: k8s.KubeConfig;
  private batchApi!: k8s.BatchV1Api;
  private coreApi!: k8s.CoreV1Api;
  private watch!: k8s.Watch;

  private readonly namespace: string;
  private readonly enabled: boolean;
  private readonly inCluster: boolean;
  private static readonly MAX_K8S_NAME_LENGTH = 63;

  constructor(private readonly config: ConfigService) {
    this.namespace = this.config.get('K8S_RUNNER_NAMESPACE') ?? 'temir-runners';
    this.enabled = this.config.get('K8S_ENABLED') !== 'false';
    this.inCluster = this.config.get('K8S_IN_CLUSTER') === 'true';
  }

  async onModuleInit() {
    if (!this.enabled) {
      this.logger.warn('K8s client disabled (K8S_ENABLED=false)');
      return;
    }

    try {
      this.kc = new k8s.KubeConfig();

      if (this.inCluster) {
        this.logger.log('Loading in-cluster K8s configuration');
        this.kc.loadFromCluster();
      } else {
        this.logger.log('Loading K8s configuration from default kubeconfig');
        this.kc.loadFromDefault();
      }

      this.batchApi = this.kc.makeApiClient(k8s.BatchV1Api);
      this.coreApi = this.kc.makeApiClient(k8s.CoreV1Api);
      this.watch = new k8s.Watch(this.kc);

      // Verify connection
      await this.verifyConnection();

      this.logger.log({
        msg: 'K8s client initialized',
        namespace: this.namespace,
        inCluster: this.inCluster,
        cluster: this.kc.getCurrentCluster()?.name,
      });
    } catch (error) {
      this.logger.error({
        msg: 'Failed to initialize K8s client',
        error: (error as Error).message,
      });
      // Don't throw - allow API to start even if K8s is unavailable
      // Operations will fail gracefully
    }
  }

  async onModuleDestroy() {
    // Cleanup if needed
  }

  /**
   * Check if K8s client is available and connected.
   */
  isAvailable(): boolean {
    return this.enabled && !!this.batchApi;
  }

  /**
   * Count runner pods in the runner namespace.
   *
   * Used for capacity/backpressure in the HostController. We count Pods (not Jobs)
   * because scheduling capacity is ultimately enforced at the Pod level.
   */
  async getRunnerPodCounts(): Promise<RunnerPodCounts> {
    this.assertAvailable();

    const labelSelector = 'app.kubernetes.io/name=temir-runner';

    const response = await this.coreApi.listNamespacedPod(
      this.namespace,
      undefined,
      undefined,
      undefined,
      undefined,
      labelSelector,
    );

    const counts: RunnerPodCounts = {
      active: 0,
      pending: 0,
      running: 0,
      unknown: 0,
      succeeded: 0,
      failed: 0,
    };

    for (const pod of response.body.items) {
      const phase = pod.status?.phase ?? 'Unknown';
      switch (phase) {
        case 'Pending':
          counts.pending += 1;
          counts.active += 1;
          break;
        case 'Running':
          counts.running += 1;
          counts.active += 1;
          break;
        case 'Succeeded':
          counts.succeeded += 1;
          break;
        case 'Failed':
          counts.failed += 1;
          break;
        default:
          counts.unknown += 1;
          counts.active += 1;
          break;
      }
    }

    return counts;
  }

  /**
   * Verify connection to the K8s cluster.
   */
  private async verifyConnection(): Promise<void> {
    try {
      await this.coreApi.listNamespacedPod(
        this.namespace,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        1,
      );
      this.logger.debug('K8s connection verified');
    } catch (error) {
      throw new Error(`K8s connection failed: ${(error as Error).message}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Job Operations
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create a K8s Job for helper execution.
   */
  async createJob(jobId: string, spec: HostJobSpec): Promise<K8sJobResult> {
    this.assertAvailable();

    const jobManifest = this.buildJobManifest(jobId, spec);

    this.logger.debug({
      msg: 'Creating K8s job',
      jobId,
      runId: spec.runId,
      namespace: this.namespace,
    });

    try {
      const response = await this.batchApi.createNamespacedJob(this.namespace, jobManifest);

      const job = response.body;

      this.logger.log({
        msg: 'K8s job created',
        jobId,
        runId: spec.runId,
        uid: job.metadata?.uid,
      });

      return {
        jobName: job.metadata?.name ?? jobId,
        namespace: this.namespace,
        uid: job.metadata?.uid ?? '',
        createdAt: job.metadata?.creationTimestamp?.toISOString() ?? new Date().toISOString(),
      };
    } catch (error) {
      const k8sError = error as { body?: { message?: string }; statusCode?: number };
      if (k8sError.statusCode === 409) {
        // Idempotency: job already exists (likely Temporal retry). Return existing metadata.
        const existing = await this.batchApi.readNamespacedJob(jobId, this.namespace);
        const job = existing.body;
        return {
          jobName: job.metadata?.name ?? jobId,
          namespace: this.namespace,
          uid: job.metadata?.uid ?? '',
          createdAt: job.metadata?.creationTimestamp?.toISOString() ?? new Date().toISOString(),
        };
      }
      this.logger.error({
        msg: 'Failed to create K8s job',
        jobId,
        runId: spec.runId,
        error: k8sError.body?.message ?? (error as Error).message,
        statusCode: k8sError.statusCode,
      });
      throw new Error(
        `Failed to create K8s job: ${k8sError.body?.message ?? (error as Error).message}`,
      );
    }
  }

  /**
   * Get the status of a K8s Job.
   */
  async getJobStatus(jobId: string): Promise<K8sJobStatus> {
    this.assertAvailable();

    try {
      const response = await this.batchApi.readNamespacedJobStatus(jobId, this.namespace);

      const job = response.body;
      const status = job.status;

      // Get pod info for more details
      const podInfo = await this.getJobPod(jobId);

      let phase: K8sJobStatus['phase'] = 'unknown';
      if (status?.succeeded && status.succeeded > 0) {
        phase = 'succeeded';
      } else if (status?.failed && status.failed > 0) {
        phase = 'failed';
      } else if (status?.active && status.active > 0) {
        phase = 'running';
      } else if (!status?.startTime) {
        phase = 'pending';
      }

      return {
        jobName: jobId,
        namespace: this.namespace,
        labels: (job.metadata?.labels as Record<string, string> | undefined) ?? undefined,
        phase,
        startTime: status?.startTime?.toISOString(),
        completionTime: status?.completionTime?.toISOString(),
        succeeded: status?.succeeded,
        failed: status?.failed,
        active: status?.active,
        conditions: status?.conditions?.map((c) => ({
          type: c.type,
          status: c.status,
          reason: c.reason,
          message: c.message,
        })),
        podName: podInfo?.name,
        podPhase: podInfo?.phase,
        nodeName: podInfo?.nodeName,
        exitCode: podInfo?.exitCode,
        terminationMessage: podInfo?.terminationMessage,
      };
    } catch (error) {
      const k8sError = error as { statusCode?: number };
      if (k8sError.statusCode === 404) {
        throw new Error(`Job ${jobId} not found`);
      }
      throw error;
    }
  }

  /**
   * Delete a K8s Job.
   */
  async deleteJob(
    jobId: string,
    propagationPolicy: 'Foreground' | 'Background' = 'Background',
  ): Promise<void> {
    this.assertAvailable();

    this.logger.debug({ msg: 'Deleting K8s job', jobId });

    try {
      await this.batchApi.deleteNamespacedJob(
        jobId,
        this.namespace,
        undefined,
        undefined,
        undefined,
        undefined,
        propagationPolicy,
      );

      this.logger.log({ msg: 'K8s job deleted', jobId });
    } catch (error) {
      const k8sError = error as { statusCode?: number };
      if (k8sError.statusCode === 404) {
        this.logger.debug({ msg: 'Job already deleted', jobId });
        return;
      }
      throw error;
    }
  }

  /**
   * Get the pod associated with a job.
   */
  private async getJobPod(jobId: string): Promise<{
    name: string;
    phase: string;
    nodeName?: string;
    exitCode?: number;
    terminationMessage?: string;
  } | null> {
    try {
      const response = await this.coreApi.listNamespacedPod(
        this.namespace,
        undefined,
        undefined,
        undefined,
        undefined,
        `job-name=${jobId}`,
      );

      const pod = response.body.items[0];
      if (!pod) return null;

      const containerStatus = pod.status?.containerStatuses?.[0];
      const terminated = containerStatus?.state?.terminated;

      return {
        name: pod.metadata?.name ?? '',
        phase: pod.status?.phase ?? 'Unknown',
        nodeName: pod.spec?.nodeName,
        exitCode: terminated?.exitCode,
        terminationMessage: terminated?.message,
      };
    } catch {
      return null;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Secret & ConfigMap Operations
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create a Secret for the run token.
   */
  async createRunTokenSecret(runId: string, token: string): Promise<void> {
    this.assertAvailable();

    const secretName = this.runTokenSecretName(runId);

    try {
      await this.coreApi.createNamespacedSecret(this.namespace, {
        apiVersion: 'v1',
        kind: 'Secret',
        metadata: {
          name: secretName,
          namespace: this.namespace,
          labels: {
            'temir.run-id': runId,
            'app.kubernetes.io/managed-by': 'temir-host-controller',
          },
        },
        type: 'Opaque',
        stringData: {
          token,
        },
      });

      this.logger.debug({ msg: 'Run token secret created', runId, secretName });
    } catch (error) {
      const k8sError = error as { statusCode?: number };
      if (k8sError.statusCode === 409) {
        // Secret already exists, update it
        await this.coreApi.replaceNamespacedSecret(secretName, this.namespace, {
          apiVersion: 'v1',
          kind: 'Secret',
          metadata: {
            name: secretName,
            namespace: this.namespace,
          },
          type: 'Opaque',
          stringData: { token },
        });
        return;
      }
      throw error;
    }
  }

  /**
   * Create a ConfigMap for run inputs.
   */
  async createInputsConfigMap(runId: string, inputs: Record<string, unknown>): Promise<void> {
    this.assertAvailable();

    const configMapName = this.inputsConfigMapName(runId);

    try {
      await this.coreApi.createNamespacedConfigMap(this.namespace, {
        apiVersion: 'v1',
        kind: 'ConfigMap',
        metadata: {
          name: configMapName,
          namespace: this.namespace,
          labels: {
            'temir.run-id': runId,
            'app.kubernetes.io/managed-by': 'temir-host-controller',
          },
        },
        data: {
          'inputs.json': JSON.stringify(inputs),
        },
      });

      this.logger.debug({ msg: 'Inputs ConfigMap created', runId, configMapName });
    } catch (error) {
      const k8sError = error as { statusCode?: number };
      if (k8sError.statusCode === 409) {
        // ConfigMap already exists
        return;
      }
      throw error;
    }
  }

  /**
   * Delete run-related secrets and configmaps.
   */
  async cleanupRunResources(runId: string): Promise<void> {
    this.assertAvailable();

    const secretName = this.runTokenSecretName(runId);
    const secretsBundleName = this.runSecretsBundleName(runId);
    const configMapName = this.inputsConfigMapName(runId);

    try {
      await this.coreApi.deleteNamespacedSecret(secretName, this.namespace);
    } catch {
      // Ignore if not found
    }

    try {
      await this.coreApi.deleteNamespacedSecret(secretsBundleName, this.namespace);
    } catch {
      // Ignore if not found
    }

    try {
      await this.coreApi.deleteNamespacedConfigMap(configMapName, this.namespace);
    } catch {
      // Ignore if not found
    }

    this.logger.debug({ msg: 'Run resources cleaned up', runId });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Log Retrieval
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get logs from a job's pod.
   */
  async getJobLogs(jobId: string, tailLines?: number): Promise<string> {
    this.assertAvailable();

    const podInfo = await this.getJobPod(jobId);
    if (!podInfo) {
      throw new Error(`No pod found for job ${jobId}`);
    }

    const response = await this.coreApi.readNamespacedPodLog(
      podInfo.name,
      this.namespace,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      tailLines,
    );

    return response.body;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Job Manifest Builder
  // ─────────────────────────────────────────────────────────────────────────────

  private buildJobManifest(jobId: string, spec: HostJobSpec): k8s.V1Job {
    const resourceConfig = RESOURCE_PROFILES[spec.profile];
    const timeoutSeconds = spec.timeoutSeconds ?? resourceConfig.timeoutSeconds;
    const serviceAccount = this.config.get('K8S_RUNNER_SERVICE_ACCOUNT') ?? 'temir-runner';
    const cleanupTtl = Number(this.config.get('JOB_CLEANUP_TTL_SECONDS') ?? 300);
    const runtimeClassName = this.config.get<string>('K8S_RUNNER_RUNTIME_CLASS') ?? undefined;
    const imagePullSecretsRaw = this.config.get<string>('K8S_RUNNER_IMAGE_PULL_SECRETS') ?? '';
    const runnerNodeSelector = this.parseNodeSelector(
      this.config.get<string>('K8S_RUNNER_NODE_SELECTOR'),
    );
    const runnerTolerations = this.parseTolerations(
      this.config.get<string>('K8S_RUNNER_TOLERATIONS'),
    );
    const imagePullSecrets = imagePullSecretsRaw
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean)
      .map((name: string) => ({ name }));

    const env: k8s.V1EnvVar[] = [
      { name: 'TEMIR_RUN_ID', value: spec.runId },
      { name: 'TEMIR_HELPER_ID', value: spec.helperId },
      { name: 'TEMIR_HELPER_VERSION', value: spec.helperVersion },
      { name: 'TEMIR_TENANT_ID', value: spec.tenantId },
      {
        name: 'TEMIR_TOOL_PROXY_URL',
        value: this.config.get('TOOL_PROXY_URL') ?? 'http://localhost:4102/invoke',
      },
      { name: 'TEMIR_INPUTS', value: JSON.stringify(spec.inputs) },
      {
        name: 'TEMIR_RUN_TOKEN',
        valueFrom: {
          secretKeyRef: {
            name: this.runTokenSecretName(spec.runId),
            key: 'token',
          },
        },
      },
    ];

    // Add custom env vars
    if (spec.env) {
      for (const [name, value] of Object.entries(spec.env)) {
        env.push({ name, value });
      }
    }

    const volumeMounts: k8s.V1VolumeMount[] = [
      { name: 'inputs', mountPath: '/temir/inputs', readOnly: true },
      { name: 'outputs', mountPath: '/temir/outputs' },
      { name: 'tmp', mountPath: '/tmp' },
    ];

    const volumes: k8s.V1Volume[] = [
      {
        name: 'inputs',
        configMap: {
          name: this.inputsConfigMapName(spec.runId),
        },
      },
      { name: 'outputs', emptyDir: {} },
      { name: 'tmp', emptyDir: {} },
    ];

    // Add secrets volume if specified
    if (spec.secrets && spec.secrets.length > 0) {
      volumeMounts.push({
        name: 'secrets',
        mountPath: '/temir/secrets',
        readOnly: true,
      });
      volumes.push({
        name: 'secrets',
        secret: {
          secretName: this.runSecretsBundleName(spec.runId),
        },
      });
    }

    const resources: k8s.V1ResourceRequirements = {
      requests: {
        cpu: resourceConfig.cpu,
        memory: resourceConfig.memory,
      },
      limits: {
        cpu: resourceConfig.cpu,
        memory: resourceConfig.memory,
      },
    };

    // Add GPU if profile has it
    if (resourceConfig.gpu) {
      resources.requests!['nvidia.com/gpu'] = String(resourceConfig.gpu);
      resources.limits!['nvidia.com/gpu'] = String(resourceConfig.gpu);
    }

    return {
      apiVersion: 'batch/v1',
      kind: 'Job',
      metadata: {
        name: jobId,
        namespace: this.namespace,
        labels: {
          'app.kubernetes.io/name': 'temir-runner',
          'app.kubernetes.io/component': 'helper-job',
          'app.kubernetes.io/managed-by': 'temir-host-controller',
          'temir.run-id': spec.runId,
          'temir.helper-id': spec.helperId,
          'temir.tenant-id': spec.tenantId,
          'temir.builder-tenant-id': spec.builderTenantId,
          'temir.profile': spec.profile,
        },
      },
      spec: {
        ttlSecondsAfterFinished: cleanupTtl,
        activeDeadlineSeconds: timeoutSeconds,
        backoffLimit: 0,
        template: {
          metadata: {
            labels: {
              'app.kubernetes.io/name': 'temir-runner',
              'app.kubernetes.io/component': 'helper-job',
              'app.kubernetes.io/managed-by': 'temir-host-controller',
              'temir.run-id': spec.runId,
              'temir.helper-id': spec.helperId,
              'temir.tenant-id': spec.tenantId,
              'temir.builder-tenant-id': spec.builderTenantId,
              'temir.profile': spec.profile,
              'temir.job-id': jobId,
            },
          },
          spec: {
            restartPolicy: 'Never',
            serviceAccountName: serviceAccount,
            ...(runtimeClassName ? { runtimeClassName } : {}),
            ...(imagePullSecrets.length ? { imagePullSecrets } : {}),
            securityContext: {
              runAsNonRoot: true,
              runAsUser: 1000,
              fsGroup: 1000,
              seccompProfile: { type: 'RuntimeDefault' },
            },
            ...(runnerTolerations?.length ? { tolerations: runnerTolerations } : {}),
            ...(runnerNodeSelector ? { nodeSelector: runnerNodeSelector } : {}),
            containers: [
              {
                name: 'runner',
                image: spec.image,
                imagePullPolicy: spec.pullPolicy ?? 'IfNotPresent',
                command: spec.entrypoint,
                args: spec.command,
                env,
                resources,
                volumeMounts,
                securityContext: {
                  allowPrivilegeEscalation: false,
                  capabilities: {
                    drop: ['ALL'],
                  },
                  readOnlyRootFilesystem: true,
                },
              },
            ],
            volumes,
          },
        },
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────────────────────────────────────

  private assertAvailable(): void {
    if (!this.isAvailable()) {
      throw new Error('K8s client is not available. Enable it with K8S_ENABLED=true');
    }
  }

  private runTokenSecretName(runId: string): string {
    return this.toK8sName(`run-${runId}-token`);
  }

  private runSecretsBundleName(runId: string): string {
    return this.toK8sName(`run-${runId}-secrets`);
  }

  private inputsConfigMapName(runId: string): string {
    return this.toK8sName(`run-${runId}-inputs`);
  }

  private toK8sName(value: string): string {
    const normalized = value
      .toLowerCase()
      .replace(/[^a-z0-9.-]+/g, '-')
      .replace(/^[^a-z0-9]+/, '')
      .replace(/[^a-z0-9]+$/, '');

    const baseName = normalized || 'temir';
    if (baseName.length <= K8sClientService.MAX_K8S_NAME_LENGTH) {
      return baseName;
    }

    const hash = createHash('sha256').update(value).digest('hex').slice(0, 8);
    const maxBaseLen = K8sClientService.MAX_K8S_NAME_LENGTH - hash.length - 1;
    const truncated = baseName.slice(0, maxBaseLen).replace(/[^a-z0-9]+$/, '') || 'temir';
    return `${truncated}-${hash}`;
  }

  private parseNodeSelector(raw?: string): Record<string, string> | undefined {
    if (!raw) return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;

    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const selector: Record<string, string> = {};
          for (const [key, value] of Object.entries(parsed)) {
            if (typeof value === 'string') {
              const normalizedKey = key.trim();
              const normalizedValue = value.trim();
              if (normalizedKey && normalizedValue) selector[normalizedKey] = normalizedValue;
            }
          }

          return Object.keys(selector).length ? selector : undefined;
        }
      } catch {
        // Fall through to key=value parsing
      }
    }

    const entries = trimmed
      .split(',')
      .map((pair) => pair.trim())
      .filter(Boolean)
      .map((pair) => {
        const index = pair.indexOf('=');
        if (index === -1) return null;
        const key = pair.slice(0, index).trim();
        const value = pair.slice(index + 1).trim();
        if (!key || !value) return null;
        return [key, value] as const;
      })
      .filter((entry): entry is readonly [string, string] => entry !== null);

    return entries.length ? Object.fromEntries(entries) : undefined;
  }

  private parseTolerations(raw?: string): k8s.V1Toleration[] | undefined {
    if (!raw) return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;

    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as k8s.V1Toleration[];
        }
      } catch {
        return undefined;
      }
    }

    return undefined;
  }

  /**
   * Get the namespace used for runner jobs.
   */
  getNamespace(): string {
    return this.namespace;
  }
}
