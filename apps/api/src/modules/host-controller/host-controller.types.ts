/**
 * Host Controller Types
 *
 * Types for Kubernetes job orchestration and native container execution.
 */

import type { HostProfile, HostJobSpec, HostJobStatus, ResourceConfig } from '@temir/schemas';

/**
 * Kubernetes job metadata returned by the controller.
 */
export interface K8sJobMetadata {
  /** Kubernetes job name */
  jobName: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Pod name (once scheduled) */
  podName?: string;
  /** Node name (once scheduled) */
  nodeName?: string;
  /** Creation timestamp */
  createdAt: string;
  /** Labels applied to the job */
  labels: Record<string, string>;
}

/**
 * Resource usage metrics from a completed job.
 */
export interface ResourceUsage {
  /** CPU seconds consumed */
  cpuSecondsUsed: number;
  /** Memory MB-seconds consumed */
  memoryMbSecondsUsed: number;
  /** GPU seconds consumed (if applicable) */
  gpuSecondsUsed?: number;
  /** Storage bytes read */
  storageBytesRead?: number;
  /** Storage bytes written */
  storageBytesWritten?: number;
  /** Network bytes sent */
  networkBytesSent?: number;
  /** Network bytes received */
  networkBytesReceived?: number;
}

/**
 * Job completion result from the host controller.
 */
export interface JobCompletionResult {
  /** Run ID */
  runId: string;
  /** Job phase (succeeded/failed) */
  phase: 'succeeded' | 'failed';
  /** Outputs from the helper (if succeeded) */
  outputs?: Record<string, unknown>;
  /** Error details (if failed) */
  error?: {
    reason: string;
    message: string;
    exitCode?: number;
    retryable: boolean;
  };
  /** Execution duration in milliseconds */
  durationMs: number;
  /** Computed platform cost in minor units */
  platformCostMinor: number;
  /** Resource usage metrics */
  resourceUsage?: ResourceUsage;
  /** Receipt ID (if registered) */
  receiptId?: string;
}

/**
 * Job creation request.
 */
export interface CreateJobRequest {
  /** Job specification */
  spec: HostJobSpec;
  /** Whether to wait for completion */
  waitForCompletion?: boolean;
  /** Callback URL for async completion notification */
  callbackUrl?: string;
}

/**
 * Job creation response.
 */
export interface CreateJobResponse {
  /** Internal job ID */
  jobId: string;
  /** Run ID */
  runId: string;
  /** Kubernetes metadata */
  k8sMetadata: K8sJobMetadata;
  /** Initial status */
  status: HostJobStatus;
}

/**
 * Configuration for the host controller.
 */
export interface HostControllerConfig {
  /** Kubernetes namespace for runner jobs */
  namespace: string;
  /** Container registry URL */
  registryUrl: string;
  /** Service account for runner pods */
  serviceAccount: string;
  /** Tool proxy URL inside the cluster */
  toolProxyUrl: string;
  /** API base URL for callbacks */
  apiBaseUrl: string;
  /** Default resource profiles */
  resourceProfiles: Record<HostProfile, ResourceConfig>;
  /** Maximum concurrent jobs */
  maxConcurrentJobs: number;
  /** Job cleanup TTL in seconds */
  jobCleanupTtlSeconds: number;
  /** Enable dry-run mode (no actual K8s operations) */
  dryRun: boolean;
}

/**
 * Job filter for listing jobs.
 */
export interface JobFilter {
  /** Filter by tenant ID */
  tenantId?: string;
  /** Filter by helper ID */
  helperId?: string;
  /** Filter by status */
  status?: Array<'pending' | 'running' | 'succeeded' | 'failed'>;
  /** Filter by creation time (after) */
  createdAfter?: Date;
  /** Filter by creation time (before) */
  createdBefore?: Date;
  /** Maximum results */
  limit?: number;
}

/**
 * Secret reference for injection.
 */
export interface SecretReference {
  /** Secret name in Vault/K8s */
  name: string;
  /** Key within the secret */
  key?: string;
  /** Mount path in container */
  mountPath?: string;
  /** Environment variable name */
  envName?: string;
}

/**
 * Network policy configuration.
 */
export interface NetworkPolicyConfig {
  /** Allowed egress domains */
  egressDomains: string[];
  /** Allowed egress ports */
  egressPorts?: number[];
  /** Allow access to tool proxy */
  allowToolProxy: boolean;
  /** Allow DNS resolution */
  allowDns: boolean;
}

/**
 * Job events for monitoring.
 */
export type JobEvent =
  | { type: 'created'; jobId: string; runId: string; timestamp: string }
  | {
      type: 'scheduled';
      jobId: string;
      runId: string;
      podName: string;
      nodeName: string;
      timestamp: string;
    }
  | { type: 'started'; jobId: string; runId: string; timestamp: string }
  | {
      type: 'completed';
      jobId: string;
      runId: string;
      result: JobCompletionResult;
      timestamp: string;
    }
  | {
      type: 'failed';
      jobId: string;
      runId: string;
      error: { reason: string; message: string };
      timestamp: string;
    }
  | { type: 'cancelled'; jobId: string; runId: string; timestamp: string }
  | { type: 'timeout'; jobId: string; runId: string; durationMs: number; timestamp: string };

export { HostProfile, HostJobSpec, HostJobStatus, ResourceConfig };
