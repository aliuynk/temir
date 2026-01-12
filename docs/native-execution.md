# Native & Containerized Helper Execution

Status: Active  
Owner: Platform / Infrastructure  
Created: December 2025

This document describes the architecture for native/containerized helper execution using Kubernetes, including hosting credits, multi-host support, and the full execution lifecycle.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
   - [DePIN / Compute Marketplace (Deferred)](#11-depin--compute-marketplace-deferred)
2. [Execution Levels](#2-execution-levels)
3. [Architecture Overview](#3-architecture-overview)
4. [Host Controller Service](#4-host-controller-service)
5. [Hosting Credits System](#5-hosting-credits-system)
6. [Kubernetes Job Orchestration](#6-kubernetes-job-orchestration)
7. [Dispatch Router](#7-dispatch-router)
8. [Security Model](#8-security-model)
9. [Resource Profiles](#9-resource-profiles)
10. [Implementation Status](#10-implementation-status)

---

## 1. Executive Summary

Temir supports multiple execution modes for helpers:

| Level  | Name              | Description                                           | Host          |
| ------ | ----------------- | ----------------------------------------------------- | ------------- |
| **L1** | External Webhook  | Delegates to external workflow systems (n8n, OpenAI)  | External      |
| **L2** | Native Container  | Platform-managed container execution on K8s           | Platform      |
| **L3** | Trusted Container | Attestation-verified execution with hardware security | Platform/BYOH |

**Current State**: L1 + L2 implemented (L2 requires a Kubernetes cluster)  
**Target State**: L3 attestation + multi-host routing + E2E hardening

---

## 1.1 DePIN / Compute Marketplace (Deferred)

This is the “Temir becomes a network of compute nodes” idea:

- A user (or company) installs a Temir host agent on their own machine(s).
- Those machines can execute helpers under Temir policy and produce receipts.
- In the far future, a marketplace could allow renting spare capacity (e.g., GPUs).

**This is explicitly deferred.** It is high leverage, but it is also high risk (abuse, fraud, reliability, and payout complexity).

### What we do first (practical path)

1. **Private BYOH** (one tenant runs on their own hosts)
2. **Partner hosts** (known operators with contracts/SLOs)
3. **Trusted execution (L3)** (attestation + verifiable host identity)
4. Only then consider an “open” marketplace model

### Prerequisites before any “open marketplace”

- Receipts are end-to-end verifiable and stable (no signature ambiguity).
- Refunds/reversals are deterministic and auditable.
- Host reputation exists (uptime, latency, failure rate, policy violations).
- Abuse controls exist (rate limits, quotas, egress restrictions, fraud detection).
- Legal/compliance is ready for payouts and cross-border tax handling.

Until those exist, we treat “DePIN compute marketplace” as a north-star concept only.

## 2. Execution Levels

### Level 1: External Webhook (Current)

```
┌─────────┐     ┌─────────────┐     ┌──────────────────────┐
│   API   │────▶│   Temporal  │────▶│ External Webhook (L1) │
│         │     │   Worker    │     │   (n8n/Make/etc.)     │
└─────────┘     └─────────────┘     └──────────────────────┘
```

- **Pros**: Quick integration, no infra management for builders
- **Cons**: No sandbox isolation, depends on external systems
- **Cost Model**: Pass-through (no platform_cost_minor)

### Level 2: Native Container (New)

```
┌─────────┐     ┌─────────────┐     ┌────────────────┐     ┌─────────────┐
│   API   │────▶│   Temporal  │────▶│ Host Controller│────▶│  K8s Job/   │
│         │     │   Worker    │     │   Service      │     │    Pod      │
└─────────┘     └─────────────┘     └────────────────┘     └─────────────┘
                                            │
                                            ▼
                                    ┌─────────────────┐
                                    │ Container Image │
                                    │    Registry     │
                                    └─────────────────┘
```

- **Pros**: Full sandbox isolation, resource limits, portable
- **Cons**: Requires builder to provide container image
- **Cost Model**: Computed platform_cost_minor from resource usage

### Level 3: Trusted Container (Future)

Same as L2, but with:

- Hardware attestation (TPM/SGX)
- Signed receipts from attested host
- Audit logs with tamper-proof storage

---

## 3. Architecture Overview

### Component Diagram

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                              Control Plane                                    │
│                                                                              │
│  ┌─────────────┐   ┌──────────────┐   ┌─────────────────┐   ┌─────────────┐ │
│  │ API Server  │   │   Policy     │   │  Host Controller │   │   Ledger    │ │
│  │             │───│   Service    │───│     Service      │───│   Service   │ │
│  │             │   │              │   │                  │   │             │ │
│  └──────┬──────┘   └──────────────┘   └────────┬─────────┘   └─────────────┘ │
│         │                                       │                             │
│         ▼                                       ▼                             │
│  ┌─────────────┐                       ┌─────────────────┐                   │
│  │  Temporal   │                       │  Host Registry  │                   │
│  │   Server    │                       │   (Metadata)    │                   │
│  └──────┬──────┘                       └─────────────────┘                   │
│         │                                                                     │
└─────────┼─────────────────────────────────────────────────────────────────────┘
          │
          ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                           Execution Plane                                     │
│                                                                              │
│  ┌─────────────────────┐   ┌─────────────────────────────────────────────┐  │
│  │  Temporal Worker    │   │              Kubernetes Cluster              │  │
│  │                     │   │  ┌──────────┐ ┌──────────┐ ┌──────────┐    │  │
│  │  ┌───────────────┐  │   │  │  Job 1   │ │  Job 2   │ │  Job N   │    │  │
│  │  │ Dispatch      │  │   │  │ (Helper) │ │ (Helper) │ │ (Helper) │    │  │
│  │  │ Router        │──┼───│  └──────────┘ └──────────┘ └──────────┘    │  │
│  │  └───────────────┘  │   │                                             │  │
│  └─────────────────────┘   └─────────────────────────────────────────────┘  │
│                                                                              │
│  ┌─────────────────────┐   ┌─────────────────────────────────────────────┐  │
│  │   L1 Webhooks       │   │           Tool Proxies                       │  │
│  │ (External Systems)  │   │  ┌─────────┐ ┌───────────┐ ┌───────────┐   │  │
│  │                     │   │  │  HTTP   │ │   Slack   │ │   Other   │   │  │
│  └─────────────────────┘   │  │  Proxy  │ │   Proxy   │ │   Proxy   │   │  │
│                            │  └─────────┘ └───────────┘ └───────────┘   │  │
│                            └─────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Request Flow (L2 Native Execution)

```
1. CreateRun Request
   │
   ▼
2. PolicyService.computeRunPricing()
   │  - Compute chargedPriceMinor (buyer pays)
   │  - Compute platform_cost_minor estimate (builder pays)
   │
   ▼
3. HostingCreditsService.validateBalance()
   │  - Check hosting:tenant:<builder> >= estimated_cost
   │  - Reserve credits (optional)
   │
   ▼
4. RunsService.createRun()
   │  - Mint Run Token with execution level
   │  - Dispatch via Temporal
   │
   ▼
5. Temporal Worker (dispatchRun activity)
   │  - DispatchRouter.route() based on manifest.host_requirements.level
   │
   ▼
6. HostController.executeJob() [for L2]
   │  - Create K8s Job with resource profile
   │  - Inject Run Token as secret
   │  - Wait for completion or timeout
   │
   ▼
7. Job Execution
   │  - Pull container image
   │  - Execute helper code
   │  - Call Tool Proxies as needed
   │  - Return outputs to Host Controller
   │
   ▼
8. HostController.finalizeExecution()
   │  - Compute actual platform_cost_minor
   │  - Build receipt payload
   │  - Report metrics
   │
   ▼
9. LedgerService.recordRunPosting()
   │  - Debit balance:tenant:<buyer>
   │  - Credit platform_revenue + publisher:<owner>
   │  - Debit hosting:tenant:<builder>
   │  - Credit platform_cost_recovery
   │
   ▼
10. Run Succeeded
```

---

## 4. Host Controller Service

The Host Controller is a new service responsible for orchestrating L2/L3 helper execution on Kubernetes.

### Responsibilities

1. **Job Lifecycle Management**
   - Create K8s Job/Pod from helper manifest + container image
   - Apply resource limits based on profile (container_small/medium/large)
   - Inject secrets (Run Token, helper secrets from Vault)
   - Monitor job status and handle timeouts

2. **Resource Metering**
   - Track CPU/memory usage per job
   - Compute platform_cost_minor from actual consumption
   - Report metrics to Prometheus

3. **Security Enforcement**
   - Apply network policies (egress only to Tool Proxies)
   - Mount secrets as read-only volumes
   - Enforce run duration limits

4. **Receipt Building**
   - Capture execution metadata (duration, resources, errors)
   - Sign receipt with host key
   - Register with Receipt Service

### API Endpoints (Internal)

```
POST   /internal/host/jobs                    # Create and start a job
GET    /internal/host/jobs/:jobId             # Get job status
DELETE /internal/host/jobs/:jobId             # Cancel a job
POST   /internal/host/jobs/:jobId/complete    # Report job completion
```

### Job Spec Generation

```typescript
interface HostJobSpec {
  runId: string;
  helperId: string;
  helperVersion: string;
  tenantId: string;
  builderTenantId: string;
  image: string; // Container image URL
  profile: HostProfile; // container_small | container_medium | container_large
  runToken: string; // JWT for Tool Proxy auth
  inputs: Record<string, unknown>;
  secrets: string[]; // Secret names to inject from Vault
  timeout: number; // Max duration in seconds
  networkPolicy: {
    egressDomains: string[]; // Allowed outbound domains
  };
}
```

---

## 5. Hosting Credits System

Builders who publish L2/L3 helpers must maintain a hosting credits balance to cover infrastructure costs.

### Ledger Accounts

| Account                              | Type      | Purpose                                |
| ------------------------------------ | --------- | -------------------------------------- |
| `hosting:tenant:<builder_tenant_id>` | Liability | Prepaid hosting credits                |
| `platform_cost_recovery`             | Revenue   | Recovered infrastructure costs         |
| `infra_expense`                      | Expense   | Actual infrastructure costs (internal) |

### Flows

#### 5.1 Builder Top-Up

When builder purchases hosting credits:

```
Debit:  asset:cash:stripe              +$50.00
Credit: hosting:tenant:<builder>       +$50.00
```

#### 5.2 Run Execution (L2)

When a platform-hosted run completes:

```
# Pricing side (buyer pays)
Debit:  balance:tenant:<buyer>         -$1.00
Credit: platform_revenue               +$0.10  (10% platform take)
Credit: publisher:<helper_owner>       +$0.90

# Hosting side (builder pays infra)
Debit:  hosting:tenant:<builder>       -$0.15  (actual platform_cost)
Credit: platform_cost_recovery         +$0.15
```

### Enforcement

```typescript
interface HostingCreditsService {
  // Get current hosting balance
  getBalance(builderTenantId: string): Promise<number>;

  // Check if builder can afford estimated cost
  validateBalance(builderTenantId: string, estimatedCostMinor: number): Promise<boolean>;

  // Reserve credits before execution (optional)
  reserveCredits(builderTenantId: string, runId: string, amountMinor: number): Promise<void>;

  // Release reservation on completion
  releaseReservation(runId: string): Promise<void>;

  // Debit actual cost after execution
  chargeHostingCost(builderTenantId: string, runId: string, actualCostMinor: number): Promise<void>;
}
```

### Configuration

```bash
# Enable hosting balance enforcement
HOSTING_BALANCE_ENFORCEMENT_ENABLED=true

# Minimum hosting balance required to run L2 helpers
HOSTING_MIN_BALANCE_MINOR=100  # $1.00

# Default cost estimate per run (used when actual can't be computed)
HOSTING_DEFAULT_COST_MINOR=10  # $0.10
```

---

## 6. Kubernetes Job Orchestration

### Resource Profiles

| Profile            | CPU  | Memory | GPU | Timeout | Cost/sec |
| ------------------ | ---- | ------ | --- | ------- | -------- |
| `container_small`  | 0.25 | 256Mi  | -   | 60s     | $0.001   |
| `container_medium` | 1.0  | 1Gi    | -   | 300s    | $0.005   |
| `container_large`  | 4.0  | 8Gi    | -   | 600s    | $0.020   |
| `job_medium`       | 2.0  | 4Gi    | -   | 1800s   | $0.010   |

### Job Template

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: 'run-${runId}'
  namespace: temir-runners
  labels:
    app.kubernetes.io/name: temir-runner
    app.kubernetes.io/component: helper-job
    temir.run-id: '${runId}'
    temir.helper-id: '${helperId}'
    temir.tenant-id: '${tenantId}'
spec:
  ttlSecondsAfterFinished: 300 # Clean up after 5 minutes
  activeDeadlineSeconds: ${timeout}
  backoffLimit: 0 # No retries at K8s level (handled by Temporal)
  template:
    metadata:
      labels:
        temir.run-id: '${runId}'
    spec:
      restartPolicy: Never
      serviceAccountName: temir-runner
      securityContext:
        runAsNonRoot: true
        runAsUser: 1000
        fsGroup: 1000
      containers:
        - name: runner
          image: '${image}'
          resources:
            requests:
              cpu: '${profile.cpu}'
              memory: '${profile.memory}'
            limits:
              cpu: '${profile.cpu}'
              memory: '${profile.memory}'
          env:
            - name: TEMIR_RUN_ID
              value: '${runId}'
            - name: TEMIR_RUN_TOKEN
              valueFrom:
                secretKeyRef:
                  name: 'run-${runId}-token'
                  key: token
            - name: TEMIR_TOOL_PROXY_URL
              # Cross-namespace DNS: runner pods live in `temir-runners`, proxies live in the platform namespace.
              # In Helm deployments this is injected by the control-plane when creating the Job.
              value: 'http://temir-platform-http-proxy.<platform-namespace>.svc.cluster.local:80/invoke'
          volumeMounts:
            - name: inputs
              mountPath: /temir/inputs
              readOnly: true
            - name: outputs
              mountPath: /temir/outputs
            # Optional secrets bundle (only when the run specifies `spec.secrets`)
            - name: secrets
              mountPath: /temir/secrets
              readOnly: true
      volumes:
        - name: inputs
          configMap:
            name: 'run-${runId}-inputs'
        - name: outputs
          emptyDir: {}
        # Optional secrets bundle (only when the run specifies `spec.secrets`)
        - name: secrets
          secret:
            secretName: 'run-${runId}-secrets'
```

### Runner Output Contract (Required)

For L2 native container execution, the platform must reliably extract **structured outputs** from the job.

**Current contract (enforced by Host Controller):**

- The container **must emit a final outputs object** as JSON using one of these formats:
  1. **Base64 single-line:** `TEMIR_OUTPUTS_JSON=<base64(json)>`
  2. **Marker block:**
     - `TEMIR_OUTPUTS_BEGIN`
     - `{ ... JSON object ... }`
     - `TEMIR_OUTPUTS_END`
- The JSON must be an **object** (`{}`), not an array. It must represent the run outputs (matching the manifest outputs shape).
- Best practice: write the outputs marker as the **last log lines** so `tail`-based retrieval remains reliable.

Example:

```text
... normal logs ...
TEMIR_OUTPUTS_BEGIN
{"draft_bill_id":"D-8821","confidence":0.93}
TEMIR_OUTPUTS_END
```

If the outputs marker is missing, the run is treated as a **failure** (`RUNNER_OUTPUTS_MISSING`), even if the Kubernetes Job exits successfully.

### Outputs Persistence + Signed Output Artifacts

To harden execution at scale, the Host Controller persists job state and outputs:

- **Persisted job state**: job lifecycle state is stored in `app_control.host_jobs` (no in-memory tracking dependency).
- **Signed output artifacts**: on successful completion, the Host Controller:
  - extracts the structured outputs once (from logs, per contract above),
  - writes `outputs.json` to object storage (S3 / MinIO) under a deterministic key:
    - `outputs/{tenantId}/{runId}/__structured__/outputs.json`
  - computes `sha256` and signs an artifact manifest (`schema: temir.output_artifact.v1`) using the platform signing key.
- **Idempotent completion**: subsequent status polls return the persisted completion result without re-scraping logs.
- **Cleanup guarantees**: a cleanup sweeper retries deletion of per-run K8s resources (token secret, inputs configmap, secrets bundle) for terminal jobs until cleanup is confirmed.

Operational knobs:

- `HOST_CONTROLLER_OUTPUTS_ARTIFACT_MAX_BYTES` (default: `262144`) — max allowed size for the serialized outputs JSON artifact.
- `HOST_CONTROLLER_CLEANUP_SWEEP_INTERVAL_MS` (default: `60000`) — enable/disable and tune cleanup retries.
- `HOST_CONTROLLER_CLEANUP_SWEEP_BATCH_SIZE` (default: `25`) — max jobs processed per sweep tick.

### Network Policy

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: temir-runner-egress
  namespace: temir-runners
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: temir-runner
  policyTypes:
    - Egress
  egress:
    # Allow DNS
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
      ports:
        - protocol: UDP
          port: 53
    # Allow HTTP proxy (tool egress) and API (result reporting) in the platform namespace
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: <platform-namespace>
          podSelector:
            matchLabels:
              app.kubernetes.io/component: http-proxy
      ports:
        - protocol: TCP
          port: 80
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: <platform-namespace>
          podSelector:
            matchLabels:
              app.kubernetes.io/component: api
      ports:
        - protocol: TCP
          port: 80
```

---

## 7. Dispatch Router

The Dispatch Router determines how to execute a run based on manifest and policy.

### Routing Logic

```typescript
interface DispatchRouter {
  route(input: RunWorkflowInput): Promise<DispatchTarget>;
}

type DispatchTarget =
  | { type: 'external_webhook'; url: string; hmacSecret: string }
  | { type: 'native_container'; image: string; profile: HostProfile }
  | { type: 'byoh'; hostId: string; endpoint: string };

async function route(input: RunWorkflowInput): Promise<DispatchTarget> {
  const manifest = await catalogService.getManifest(input.helperId, input.helperVersion);
  const level = manifest.host_requirements?.level ?? 'L1';

  switch (level) {
    case 'L1':
      // External webhook (n8n, OpenAI, etc.)
      const webhookConfig = await getWebhookConfig(input.helperId);
      return {
        type: 'external_webhook',
        url: webhookConfig.webhookUrl,
        hmacSecret: webhookConfig.hmacSecret,
      };

    case 'L2':
      // Native container execution
      const imageConfig = await getContainerConfig(input.helperId, input.helperVersion);
      return {
        type: 'native_container',
        image: imageConfig.imageUrl,
        profile: manifest.host_requirements?.profile ?? 'container_small',
      };

    case 'L3':
      // Trusted execution (BYOH or platform attestation)
      const host = await hostRegistry.selectHost({
        level: 'L3',
        regions: manifest.host_requirements?.regions,
      });
      return {
        type: 'byoh',
        hostId: host.id,
        endpoint: host.endpoint,
      };

    default:
      throw new Error(`Unsupported execution level: ${level}`);
  }
}
```

---

## 8. Security Model

### Run Token Claims (Extended for L2)

```typescript
interface RunTokenClaims {
  // Existing claims
  iss: string; // 'temir.control-plane'
  sub: string; // run_id
  aud: string; // 'hosts'
  helper_id: string;
  version: string;
  install_id: string;
  tenant_id: string;
  surface: string;
  allow_connectors: string[];
  allow_domains: string[];
  data_classes: string[];
  max_budget_minor: number;
  currency: string;
  max_duration_ms: number;
  max_model_tokens: number;

  // New L2 claims
  execution_level: 'L1' | 'L2' | 'L3';
  builder_tenant_id: string; // For hosting credits
  container_image?: string; // For L2/L3
  resource_profile?: HostProfile; // For L2/L3
  estimated_cost_minor?: number; // For L2/L3
}
```

### Container Security Context

```yaml
securityContext:
  # Run as non-root
  runAsNonRoot: true
  runAsUser: 1000
  fsGroup: 1000

  # Drop all capabilities
  capabilities:
    drop:
      - ALL

  # Read-only root filesystem
  readOnlyRootFilesystem: true

  # No privilege escalation
  allowPrivilegeEscalation: false
```

### Network Isolation

1. **Egress**: Only to Tool Proxies (HTTP, Slack, etc.)
2. **Ingress**: None (Jobs are not exposed)
3. **DNS**: Only kube-system for service discovery

---

## 9. Resource Profiles

### Profile Definitions

```typescript
const RESOURCE_PROFILES: Record<HostProfile, ResourceConfig> = {
  container_small: {
    cpu: '250m',
    memory: '256Mi',
    timeoutSeconds: 60,
    costPerSecondMinor: 0.001, // $0.001/sec = $0.06/min
  },
  container_medium: {
    cpu: '1000m',
    memory: '1Gi',
    timeoutSeconds: 300,
    costPerSecondMinor: 0.005, // $0.005/sec = $0.30/min
  },
  container_large: {
    cpu: '4000m',
    memory: '8Gi',
    timeoutSeconds: 600,
    costPerSecondMinor: 0.02, // $0.020/sec = $1.20/min
  },
  job_medium: {
    cpu: '2000m',
    memory: '4Gi',
    timeoutSeconds: 1800,
    costPerSecondMinor: 0.01, // $0.010/sec = $0.60/min
  },
};
```

### Cost Calculation

```typescript
function computePlatformCost(
  profile: HostProfile,
  durationMs: number,
  additionalCosts?: { modelTokens?: number; storageBytes?: number },
): number {
  const config = RESOURCE_PROFILES[profile];
  const durationSeconds = Math.ceil(durationMs / 1000);

  // Base compute cost
  let costMinor = durationSeconds * config.costPerSecondMinor;

  // Additional model token cost (if using AI tools)
  if (additionalCosts?.modelTokens) {
    costMinor += additionalCosts.modelTokens * 0.00001; // $0.01 per 1K tokens
  }

  // Additional storage cost
  if (additionalCosts?.storageBytes) {
    const storageGb = additionalCosts.storageBytes / 1024 ** 3;
    costMinor += storageGb * 0.01; // $0.01 per GB
  }

  return Math.ceil(costMinor); // Round up to whole cents
}
```

---

## 10. Implementation Status

### Completed ✅

| Component           | Status | Notes                               |
| ------------------- | ------ | ----------------------------------- |
| L1 External Webhook | ✅     | Temporal worker direct dispatch     |
| Run Token System    | ✅     | Ed25519 signed JWTs                 |
| Temporal Workflows  | ✅     | Run orchestration with retry        |
| Tool Proxies        | ✅     | HTTP, Slack proxies                 |
| Ledger System       | ✅     | Double-entry accounting             |
| Manifest Schema     | ✅     | host_requirements, container config |
| Hosting Credits     | ✅     | Ledger service, enforcement, UI     |
| Host Controller     | ✅     | K8s Job orchestration service       |
| Dispatch Router     | ✅     | Multi-level routing (L1/L2/L3)      |
| K8s Client          | ✅     | Job CRUD, secrets, configmaps       |
| Container Registry  | ✅     | GHCR, ECR, Docker Hub validation    |
| Builder Console UI  | ✅     | Hosting credits dashboard           |
| Stripe Integration  | ✅     | Hosting credits checkout & webhook  |

### In Progress 🚧

| Component       | Status | Notes                          |
| --------------- | ------ | ------------------------------ |
| E2E Integration | 🚧     | Full L2 execution flow testing |
| Production K8s  | 🚧     | K3s deployment on Hetzner      |

### Planned 📋

| Component      | Status | Notes                         |
| -------------- | ------ | ----------------------------- |
| BYOH Protocol  | 📋     | Third-party host registration |
| L3 Attestation | 📋     | TPM/SGX support               |
| GPU Profiles   | 📋     | NVIDIA GPU scheduling         |
| Image Build CI | 📋     | GitHub Actions for helpers    |

---

## Related Documentation

- [Pricing & Policy](./pricing-and-policy.md) - Run pricing and hosting credits
- [Technical Deep-Dive](./technical-deep-dive.md) - Temporal, Ledger, Security
- [Environment Configuration](./environment-configuration.md) - Required env vars
- [Observability](./observability.md) - Logs, metrics, traces

---

## Changelog

| Date     | Change                                                               |
| -------- | -------------------------------------------------------------------- |
| Dec 2025 | Initial document                                                     |
| Dec 2025 | Added K8sClientService with full job lifecycle management            |
| Dec 2025 | Added ContainerRegistryService for GHCR/ECR/DockerHub validation     |
| Dec 2025 | Added HostingCreditsService with balance tracking and enforcement    |
| Dec 2025 | Added Stripe integration for hosting credits top-up                  |
| Dec 2025 | Added Builder Console UI with hosting credits dashboard              |
| Dec 2025 | Added Kubernetes infrastructure (RBAC, NetworkPolicy, ResourceQuota) |
| Dec 2025 | Added Helm-managed runner resources (RBAC, NetworkPolicy, quotas)    |
