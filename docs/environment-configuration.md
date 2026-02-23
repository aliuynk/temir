# Environment Configuration Reference

**Status**: Active  
**Owner**: Platform / DevEx

This document provides a comprehensive reference for all environment variables across the Temir platform. It follows industry-standard conventions for naming, organization, and security practices.

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Configuration Hierarchy](#configuration-hierarchy)
3. [Naming Conventions](#naming-conventions)
4. [Environment Variable Reference](#environment-variable-reference)
   - [Core Application](#core-application)
   - [API Service](#api-service)
   - [Database Configuration](#database-configuration)
   - [Authentication (Clerk)](#authentication-clerk)
   - [Temporal Workflow Engine](#temporal-workflow-engine)
   - [Cryptographic Keys](#cryptographic-keys)
   - [Payments (Stripe)](#payments-stripe)
   - [Object Storage (S3)](#object-storage-s3)
   - [Slack Integration](#slack-integration)
   - [Observability](#observability)
   - [Host Controller / Kubernetes](#host-controller--kubernetes)
   - [Web Application](#web-application)
   - [Host Agent](#host-agent)
   - [Egress Proxies](#egress-proxies)
5. [Environment-Specific Configurations](#environment-specific-configurations)
6. [Security Best Practices](#security-best-practices)
7. [Secrets Management](#secrets-management)
8. [Validation & Troubleshooting](#validation--troubleshooting)

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              TEMIR                                   │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌─────────────┐   ┌─────────────┐   ┌──────────────┐                      │
│  │   Web App   │   │     API     │   │   Temporal   │                      │
│  │  (Next.js)  │──▶│  (NestJS)   │──▶│    Worker    │                      │
│  └─────────────┘   └──────┬──────┘   └──────────────┘                      │
│                           │                                                  │
│              ┌────────────┼────────────┐                                    │
│              │            │            │                                    │
│         ┌────▼────┐  ┌────▼────┐  ┌────▼────┐                              │
│         │ Control │  │ Ledger  │  │Temporal │                              │
│         │   DB    │  │   DB    │  │ Server  │                              │
│         └─────────┘  └─────────┘  └─────────┘                              │
│                                                                              │
│  Execution (by level):                                                       │
│   - L1: Temporal Worker → external webhook target                            │
│   - L2/L3: Temporal Worker → Host Controller → Kubernetes Job                │
│   - BYOH (optional): Temporal Worker → Host Agent (builder/operator hosted)  │
│                                                                              │
│  External Services: Clerk, Stripe, Slack, S3, Sentry, OpenTelemetry        │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Configuration Hierarchy

Environment configuration follows a cascading precedence model:

```
1. Runtime Environment Variables (highest priority)
2. Service-specific .env files (apps/<service>/.env)
3. Root .env file (project root)
4. Default values in code (lowest priority)
```

The API service loads configuration from:

```typescript
ConfigModule.forRoot({
  envFilePath: ['.env', '../../.env'],
});
```

---

## Naming Conventions

We follow industry-standard naming conventions:

### Pattern: `{SERVICE}_{SUBSYSTEM}_{PROPERTY}`

| Category       | Prefix                      | Example                    |
| -------------- | --------------------------- | -------------------------- |
| Database       | `CONTROL_DB_`, `LEDGER_DB_` | `CONTROL_DB_URL`           |
| Stripe         | `STRIPE_`                   | `STRIPE_SECRET_KEY`        |
| Slack          | `SLACK_`                    | `SLACK_CLIENT_ID`          |
| S3/Storage     | `S3_`                       | `S3_BUCKET`                |
| Temporal       | `TEMPORAL_`                 | `TEMPORAL_ADDRESS`         |
| OpenTelemetry  | `OTEL_`                     | `OTEL_ENABLED`             |
| Sentry         | `SENTRY_`                   | `SENTRY_DSN`               |
| Kubernetes     | `K8S_`                      | `K8S_NAMESPACE`            |
| Next.js Public | `NEXT_PUBLIC_`              | `NEXT_PUBLIC_API_BASE_URL` |
| Feature Flags  | `FEATURE_`                  | `FEATURE_NATIVE_EXECUTION` |

### Guidelines

- Use `SCREAMING_SNAKE_CASE`
- Boolean values: `true` / `false` (lowercase strings)
- URLs: Include protocol, no trailing slash
- Durations: Include unit suffix (`_MS`, `_SECONDS`)
- Sizes: Include unit suffix (`_MB`, `_BYTES`)

---

## Environment Variable Reference

### Core Application

| Variable     | Type   | Default                 | Description                                                       |
| ------------ | ------ | ----------------------- | ----------------------------------------------------------------- |
| `NODE_ENV`   | enum   | `development`           | Runtime environment: `development`, `test`, `production`          |
| `LOG_LEVEL`  | enum   | `info`                  | Logging verbosity: `debug`, `info`, `warn`, `error`               |
| `PORT`       | number | `4000`                  | API server listen port                                            |
| `WEB_ORIGIN` | string | `http://localhost:3000` | CORS allowlist (comma-separated origins; supports `*.domain.tld`) |

---

### API Service

| Variable             | Type   | Default                 | Description                              |
| -------------------- | ------ | ----------------------- | ---------------------------------------- |
| `PORT`               | number | `4000`                  | HTTP server port                         |
| `WEB_ORIGIN`         | string | `http://localhost:3000` | CORS allowlist (comma-separated origins) |
| `INTERNAL_API_TOKEN` | string | Required                | Shared secret for internal service auth  |

---

### Database Configuration

Temir uses **two separate PostgreSQL databases** for isolation:

| Database        | Purpose                                   | Local Port |
| --------------- | ----------------------------------------- | ---------- |
| `temir_control` | Operational data (tenants, helpers, runs) | 5432       |
| `temir_ledger`  | Append-only financial ledger              | 5433       |

#### Why Two Databases?

- **Data Isolation**: Financial data protected from accidental schema changes
- **Access Control**: Stricter privileges on ledger database
- **Independent Scaling**: Each can be scaled/replicated independently
- **Compliance**: Easier audit trails for SOC 2/HIPAA

#### Control Database (Operational Data)

| Variable                             | Type    | Default                                                                         | Description                         |
| ------------------------------------ | ------- | ------------------------------------------------------------------------------- | ----------------------------------- |
| `CONTROL_DB_URL`                     | string  | `postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control` | Connection string                   |
| `CONTROL_DB_POOL_MAX`                | number  | `20`                                                                            | Maximum pool connections            |
| `CONTROL_DB_POOL_MIN`                | number  | `2`                                                                             | Minimum pool connections            |
| `CONTROL_DB_IDLE_TIMEOUT_MS`         | number  | `10000`                                                                         | Idle connection timeout             |
| `CONTROL_DB_CONNECTION_TIMEOUT_MS`   | number  | `5000`                                                                          | Connection timeout                  |
| `CONTROL_DB_SSL`                     | boolean | `false`                                                                         | Enable SSL/TLS                      |
| `CONTROL_DB_SSL_REJECT_UNAUTHORIZED` | boolean | `true`                                                                          | Reject invalid SSL certs            |
| `CONTROL_DB_SSL_CA`                  | string  | -                                                                               | CA bundle (inline PEM or file path) |

#### Ledger Database (Financial Data - SEPARATE DATABASE)

| Variable                            | Type    | Default                                                                      | Description                         |
| ----------------------------------- | ------- | ---------------------------------------------------------------------------- | ----------------------------------- |
| `LEDGER_DB_URL`                     | string  | `postgres://temir_ledger_user:temir_ledger_pass@localhost:5433/temir_ledger` | Connection string                   |
| `LEDGER_DB_POOL_MAX`                | number  | `10`                                                                         | Maximum pool connections            |
| `LEDGER_DB_POOL_MIN`                | number  | `1`                                                                          | Minimum pool connections            |
| `LEDGER_DB_IDLE_TIMEOUT_MS`         | number  | `30000`                                                                      | Idle connection timeout             |
| `LEDGER_DB_CONNECTION_TIMEOUT_MS`   | number  | `5000`                                                                       | Connection timeout                  |
| `LEDGER_DB_SSL`                     | boolean | `false`                                                                      | Enable SSL/TLS                      |
| `LEDGER_DB_SSL_REJECT_UNAUTHORIZED` | boolean | `true`                                                                       | Reject invalid SSL certs            |
| `LEDGER_DB_SSL_CA`                  | string  | -                                                                            | CA bundle (inline PEM or file path) |

**Connection String Format:**

```
postgres://user:password@host:port/database
```

**Local Development:**

```bash
# Control database (port 5432)
CONTROL_DB_URL=postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control

# Ledger database (port 5433)
LEDGER_DB_URL=postgres://temir_ledger_user:temir_ledger_pass@localhost:5433/temir_ledger
```

**Production (Separate Servers):**

```bash
# Hetzner / Self-hosted PostgreSQL
CONTROL_DB_URL=postgres://user:${PASSWORD}@control-db.internal:5432/temir_control
LEDGER_DB_URL=postgres://user:${PASSWORD}@ledger-db.internal:5432/temir_ledger
CONTROL_DB_SSL=true
LEDGER_DB_SSL=true
```

**Production (Supabase):**

- Prefer the **Session pooler** endpoint for application traffic (IPv4, pgBouncer).
- Some Supabase direct DB endpoints can resolve to IPv6-only; Kubernetes pods may not have IPv6 egress
  even when the node does (common with K3s + Flannel).

```bash
CONTROL_DB_URL=postgresql://postgres.<control-project-ref>:${CONTROL_DB_PASSWORD}@aws-1-<region>.pooler.supabase.com:5432/postgres
LEDGER_DB_URL=postgresql://postgres.<ledger-project-ref>:${LEDGER_DB_PASSWORD}@aws-1-<region>.pooler.supabase.com:5432/postgres

CONTROL_DB_SSL=true
LEDGER_DB_SSL=true

# If you see `SELF_SIGNED_CERT_IN_CHAIN` from Node, either:
# - set *_DB_SSL_REJECT_UNAUTHORIZED=false (TLS encrypted, but CA not verified), OR
# - provide *_DB_SSL_CA and keep *_DB_SSL_REJECT_UNAUTHORIZED=true.
CONTROL_DB_SSL_REJECT_UNAUTHORIZED=false
LEDGER_DB_SSL_REJECT_UNAUTHORIZED=false
```

---

### Authentication (Clerk)

| Variable                | Type   | Default      | Description                                                 |
| ----------------------- | ------ | ------------ | ----------------------------------------------------------- |
| `CLERK_ISSUER_URL`      | string | **Required** | Clerk instance URL (e.g., `https://xxx.clerk.accounts.dev`) |
| `CLERK_SECRET_KEY`      | string | **Required** | Clerk backend secret key (`sk_...`)                         |
| `CLERK_PUBLISHABLE_KEY` | string | **Required** | Clerk frontend publishable key (`pk_...`)                   |

**Web App (Next.js):**

| Variable                            | Type   | Description                                        |
| ----------------------------------- | ------ | -------------------------------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | string | Same as `CLERK_PUBLISHABLE_KEY`, exposed to client |

---

### Temporal Workflow Engine

| Variable              | Type   | Default          | Description                          |
| --------------------- | ------ | ---------------- | ------------------------------------ |
| `TEMPORAL_ADDRESS`    | string | `localhost:7233` | Temporal server gRPC address         |
| `TEMPORAL_NAMESPACE`  | string | `default`        | Temporal namespace                   |
| `TEMPORAL_TASK_QUEUE` | string | `runs.default`   | Task queue name                      |
| `TEMPORAL_TLS_CERT`   | string | -                | TLS certificate (for Temporal Cloud) |
| `TEMPORAL_TLS_KEY`    | string | -                | TLS private key (for Temporal Cloud) |

**Worker-Specific:**

| Variable                                        | Type   | Default                 | Description                                            |
| ----------------------------------------------- | ------ | ----------------------- | ------------------------------------------------------ |
| `TEMPORAL_WORKER_MAX_CONCURRENT_ACTIVITIES`     | number | `10`                    | Max concurrent activity executions                     |
| `TEMPORAL_WORKER_MAX_CONCURRENT_WORKFLOW_TASKS` | number | `10`                    | Max concurrent workflow tasks                          |
| `RUNS_API_BASE_URL`                             | string | `http://localhost:4000` | Control-plane API base URL (used by worker activities) |
| `INTERNAL_API_TOKEN`                            | string | **Required**            | Internal auth token for `/v1/internal/*` routes        |
| `HOST_CONTROLLER_POLL_INTERVAL_MS`              | number | `2000`                  | Poll interval for L2 job status via Host Controller    |
| `HOST_AGENT_URL`                                | string | `http://localhost:4200` | Optional BYOH/legacy host-agent base URL               |
| `HOST_AGENT_TIMEOUT_MS`                         | number | `45000`                 | Optional host-agent request timeout (ms)               |

---

### Cryptographic Keys

#### Run Token Signing (EdDSA/Ed25519)

Run Tokens authorize helper execution and carry security policies.

| Variable                            | Type   | Default               | Description                       |
| ----------------------------------- | ------ | --------------------- | --------------------------------- |
| `RUN_TOKEN_PRIVATE_KEY`             | string | Dev fallback          | Ed25519 private key in PEM format |
| `RUN_TOKEN_ISSUER`                  | string | `temir.control-plane` | JWT issuer claim                  |
| `RUN_TOKEN_TTL_SECONDS`             | number | `300`                 | Token validity duration           |
| `RUN_TOKEN_DEFAULT_MAX_DURATION_MS` | number | `60000`               | Default max run duration          |
| `RUN_TOKEN_MAX_MODEL_TOKENS`        | number | `100000`              | Default max LLM tokens per run    |

#### Receipt Signing (EdDSA/Ed25519)

Receipts provide cryptographic proof of run completion.

| Variable                      | Type   | Default                               | Description         |
| ----------------------------- | ------ | ------------------------------------- | ------------------- |
| `RECEIPT_SIGNING_PRIVATE_KEY` | string | Falls back to `RUN_TOKEN_PRIVATE_KEY` | Ed25519 private key |

**Key Generation:**

```bash
# Generate Ed25519 key pair
openssl genpkey -algorithm Ed25519 -out private_key.pem
openssl pkey -in private_key.pem -pubout -out public_key.pem

# Convert to single-line for env var (escape newlines)
cat private_key.pem | tr '\n' ' ' | sed 's/ /\\n/g'
```

> ⚠️ **CRITICAL**: In production, `RUN_TOKEN_PRIVATE_KEY` MUST be explicitly configured. The API will refuse to start in production mode without it.

---

### Payments (Stripe)

| Variable                         | Type    | Default      | Description                         |
| -------------------------------- | ------- | ------------ | ----------------------------------- |
| `STRIPE_SECRET_KEY`              | string  | **Required** | Stripe API secret key               |
| `STRIPE_PUBLISHABLE_KEY`         | string  | **Required** | Stripe publishable key (for client) |
| `STRIPE_WEBHOOK_SECRET`          | string  | **Required** | Webhook endpoint signing secret     |
| `STRIPE_CONNECT_WEBHOOK_SECRET`  | string  | -            | Connect webhook signing secret      |
| `STRIPE_PLATFORM_ACCOUNT_ID`     | string  | -            | Platform Stripe account ID          |
| `STRIPE_APPLICATION_FEE_PERCENT` | number  | `20`         | Platform fee percentage (0-100)     |
| `STRIPE_ENABLE_CONNECT`          | boolean | `true`       | Enable Stripe Connect for builders  |
| `STRIPE_ENABLE_SUBSCRIPTIONS`    | boolean | `true`       | Enable subscription products        |
| `STRIPE_ENABLE_MANUAL_PAYOUTS`   | boolean | `false`      | Enable manual payout controls       |

---

### Object Storage (S3-Compatible)

Uses S3-compatible storage (MinIO, Cloudflare R2, Backblaze B2, or any S3-compatible service).

| Variable               | Type    | Default         | Description                              |
| ---------------------- | ------- | --------------- | ---------------------------------------- |
| `S3_BUCKET`            | string  | `temir-uploads` | Bucket name                              |
| `S3_REGION`            | string  | `us-east-1`     | Region (for signature)                   |
| `S3_ENDPOINT`          | string  | -               | Custom endpoint URL                      |
| `S3_ACCESS_KEY_ID`     | string  | -               | Access key                               |
| `S3_SECRET_ACCESS_KEY` | string  | -               | Secret key                               |
| `S3_FORCE_PATH_STYLE`  | boolean | `false`         | Use path-style URLs (required for MinIO) |

**Local Development (MinIO):**

```bash
S3_ENDPOINT=http://localhost:9000
S3_ACCESS_KEY_ID=minioadmin
S3_SECRET_ACCESS_KEY=minioadmin
S3_FORCE_PATH_STYLE=true
```

**Production (Cloudflare R2 - Recommended for Hetzner):**

```bash
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_BUCKET=temir-uploads-prod
S3_ACCESS_KEY_ID=xxx
S3_SECRET_ACCESS_KEY=xxx
S3_FORCE_PATH_STYLE=false
```

---

### Slack Integration

| Variable               | Type    | Default                 | Description                      |
| ---------------------- | ------- | ----------------------- | -------------------------------- |
| `SLACK_ENABLED`        | boolean | `true`                  | Enable/disable Slack integration |
| `SLACK_CLIENT_ID`      | string  | **Required if enabled** | Slack App client ID              |
| `SLACK_CLIENT_SECRET`  | string  | **Required if enabled** | Slack App client secret          |
| `SLACK_SIGNING_SECRET` | string  | **Required if enabled** | Request signing secret           |
| `SLACK_REDIRECT_URI`   | string  | **Required if enabled** | OAuth callback URL               |
| `SLACK_STATE_SECRET`   | string  | Auto-generated          | OAuth state signing secret       |

**OAuth Redirect URI Format:**

```
https://{your-domain}/console/integrations/slack/callback
```

---

### Google OAuth (Connectors)

Temir owns OAuth2 app credentials for platform connectors (GA4, Gmail, etc.). These credentials are used to mint per-user **Connector Grants** (refresh tokens stored server-side) as described in `docs/connectors-and-grants.md`.

| Variable                     | Type   | Default                            | Description                            |
| ---------------------------- | ------ | ---------------------------------- | -------------------------------------- |
| `GOOGLE_OAUTH_CLIENT_ID`     | string | **Required for Google connectors** | Google OAuth2 client ID                |
| `GOOGLE_OAUTH_CLIENT_SECRET` | string | **Required for Google connectors** | Google OAuth2 client secret            |
| `GOOGLE_OAUTH_REDIRECT_URI`  | string | **Required for Google connectors** | OAuth callback URL (platform endpoint) |
| `GOOGLE_OAUTH_STATE_SECRET`  | string | **Required for Google connectors** | State signing secret (HMAC)            |

**Recommended redirect URI (platform-managed):**

```
https://api.temir.ai/v1/connectors/ga4/oauth/callback
```

**Security notes**

- Store `GOOGLE_OAUTH_CLIENT_SECRET` in your secret manager; never commit it.
- Rotate secrets periodically; support overlap during rotation.
- Always validate `returnTo`/redirects against an allow-list to prevent open redirects.

---

### Observability

#### OpenTelemetry

| Variable                      | Type    | Default                                                         | Description                                     |
| ----------------------------- | ------- | --------------------------------------------------------------- | ----------------------------------------------- |
| `OTEL_ENABLED`                | boolean | `false`                                                         | Enable OpenTelemetry                            |
| `OTEL_SERVICE_NAME`           | string  | `temir-api`                                                     | Service name in traces                          |
| `OTEL_SERVICE_NAMESPACE`      | string  | `temir`                                                         | Service namespace                               |
| `OTEL_SERVICE_VERSION`        | string  | Package version                                                 | Service version                                 |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | string  | `http://localhost:4318`                                         | OTLP collector endpoint                         |
| `OTEL_LOG_LEVEL`              | enum    | `info`                                                          | SDK log level: `debug`, `info`, `warn`, `error` |
| `OTEL_TRACE_HEADER_ALLOWLIST` | string  | `traceparent,tracestate,baggage`                                | Trace headers allowed for propagation           |
| `OTEL_TRACE_HEADER_DENYLIST`  | string  | `authorization,proxy-authorization,cookie,set-cookie,x-api-key` | Headers blocked from propagation                |

#### Sentry

| Variable                             | Type   | Default          | Description                                     |
| ------------------------------------ | ------ | ---------------- | ----------------------------------------------- |
| `SENTRY_DSN`                         | string | -                | Sentry Data Source Name (enables Sentry if set) |
| `SENTRY_ENVIRONMENT`                 | string | `NODE_ENV` value | Environment tag                                 |
| `SENTRY_RELEASE`                     | string | -                | Release/version identifier                      |
| `SENTRY_TRACES_SAMPLE_RATE`          | number | `0.05`           | Performance trace sample rate (0-1)             |
| `SENTRY_PROFILES_SAMPLE_RATE`        | number | `0`              | Profiling sample rate (0-1)                     |
| `SENTRY_REPLAYS_ERROR_SAMPLE_RATE`   | number | `1.0`            | Session replay on error (web only)              |
| `SENTRY_REPLAYS_SESSION_SAMPLE_RATE` | number | `0`              | Session replay rate (web only)                  |

**Web Build (CI/CD):**

| Variable            | Description                      |
| ------------------- | -------------------------------- |
| `SENTRY_ORG`        | Sentry organization slug         |
| `SENTRY_PROJECT`    | Sentry project slug              |
| `SENTRY_AUTH_TOKEN` | Sentry API token for source maps |

**Grafana Production SSO (for observability stack bootstrap):**

Add these to `temir-external-secrets` in `temir-production` so
`scripts/deploy/install-observability-stack.sh --grafana-auth github` can sync them into the observability namespace.

| Variable                       | Type   | Description                                         |
| ------------------------------ | ------ | --------------------------------------------------- |
| `GRAFANA_GITHUB_CLIENT_ID`     | string | GitHub OAuth app client ID                          |
| `GRAFANA_GITHUB_CLIENT_SECRET` | string | GitHub OAuth app client secret                      |
| `GRAFANA_GITHUB_ALLOWED_ORGS`  | string | Comma-separated GitHub org slugs allowed to sign in |

---

### Host Controller / Kubernetes

| Variable                        | Type    | Default                       | Description                                                  |
| ------------------------------- | ------- | ----------------------------- | ------------------------------------------------------------ |
| `HOST_CONTROLLER_DRY_RUN`       | boolean | `false`                       | Simulate K8s operations                                      |
| `K8S_ENABLED`                   | boolean | `true`                        | Enable Kubernetes client                                     |
| `K8S_IN_CLUSTER`                | boolean | `false`                       | Use in-cluster config                                        |
| `K8S_RUNNER_NAMESPACE`          | string  | `temir-runners`               | Namespace for runner jobs                                    |
| `K8S_RUNNER_SERVICE_ACCOUNT`    | string  | `temir-runner`                | ServiceAccount for jobs                                      |
| `K8S_RUNNER_LOG_TAIL_LINES`     | number  | `200`                         | Tail lines to fetch when extracting outputs from job logs    |
| `K8S_RUNNER_RUNTIME_CLASS`      | string  | -                             | Optional `runtimeClassName` (e.g. `gvisor`, `kata`)          |
| `K8S_RUNNER_IMAGE_PULL_SECRETS` | string  | -                             | Comma-separated image pull secret names                      |
| `CONTAINER_REGISTRY_URL`        | string  | `ghcr.io/temir`               | Container registry base URL                                  |
| `MAX_CONCURRENT_JOBS`           | number  | `100`                         | Soft cap (dev/dry-run); enforce with K8s quota in production |
| `JOB_CLEANUP_TTL_SECONDS`       | number  | `300`                         | TTL for completed jobs                                       |
| `TOOL_PROXY_URL`                | string  | `http://http-proxy.../invoke` | HTTP Tool Proxy `/invoke` endpoint used by runner containers |

---

### Web Application

| Variable                            | Type   | Description                    |
| ----------------------------------- | ------ | ------------------------------ |
| `NEXT_PUBLIC_API_BASE_URL`          | string | API server URL                 |
| `NEXT_PUBLIC_ROOT_DOMAIN`           | string | Root domain for tenant routing |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | string | Clerk publishable key          |
| `NEXT_PUBLIC_SENTRY_DSN`            | string | Sentry DSN for client-side     |

> Note: All `NEXT_PUBLIC_*` variables are exposed to the browser bundle.

---

### Host Agent

The Host Agent is an **optional** component for Bring‑Your‑Own‑Host (BYOH) or legacy dispatch paths.

- **Platform L2/L3**: handled by **Host Controller (API) → Kubernetes Jobs**.
- **L1 external webhooks**: dispatched directly by the **Temporal worker** (no host agent).

| Variable                           | Type   | Default                                | Description                                        |
| ---------------------------------- | ------ | -------------------------------------- | -------------------------------------------------- |
| `HOST_AGENT_ID`                    | string | `host-local`                           | Unique agent identifier                            |
| `API_BASE_URL`                     | string | `http://localhost:4000`                | Control plane API URL                              |
| `RUN_TOKEN_JWKS_URL`               | string | `{API_BASE_URL}/v1/internal/keys/jwks` | JWKS endpoint for token verification               |
| `RUN_TOKEN_JWKS_CACHE_TTL_SECONDS` | number | `300`                                  | JWKS cache duration                                |
| `RUN_TOKEN_ISSUER`                 | string | `temir.control-plane`                  | Expected token issuer                              |
| `N8N_WEBHOOK_URL`                  | string | -                                      | Upstream webhook URL for BYOH/legacy L1 delegation |
| `N8N_HMAC_SECRET`                  | string | -                                      | HMAC secret for webhook request signing            |

---

### Execution Level Architecture

Temir supports three execution levels, each with different dispatch paths:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         EXECUTION LEVEL ROUTING                             │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  L1 - External Webhook (Delegated Execution)                                │
│  ────────────────────────────────────────────                               │
│    • Dispatcher: Temporal Worker (dispatchL1Webhook activity)               │
│    • Webhook URL: manifest.host_requirements.webhook.url                    │
│    • Fallback: N8N_WEBHOOK_URL env var (legacy/demo only)                   │
│    • Host Agent: NOT INVOLVED                                               │
│    • Use cases: n8n, OpenAI, Make, Zapier, custom webhooks                  │
│                                                                              │
│  L2 - Native Container (Platform-Managed K8s)                               │
│  ─────────────────────────────────────────────                              │
│    • Dispatcher: Temporal Worker → Host Controller → K8s Jobs               │
│    • Container image: manifest.host_requirements.container.image            │
│    • Host Controller: Creates Job, monitors status, extracts outputs        │
│    • Use cases: Custom Docker images, Playwright, headless browsers         │
│                                                                              │
│  L3 - Trusted Container (Attestation-Verified)                              │
│  ────────────────────────────────────────────                               │
│    • Same as L2 with TPM/SGX attestation verification                       │
│    • Use cases: Sensitive data, compliance requirements                     │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

#### L1 Webhook Configuration (In Helper Manifest)

For production L1 helpers, the webhook URL should be configured in the helper manifest, NOT via environment variables:

```yaml
# Helper manifest (YAML representation)
host_requirements:
  level: 'L1'
  webhook:
    url: 'https://n8n.builder.example.com/webhook/my-workflow'
    timeout_ms: 30000
    hmac_secret_ref: 'builder-hmac-secret' # Reference to Vault secret
    headers:
      X-Custom-Header: 'value'
```

The `N8N_WEBHOOK_URL` environment variable is only used as a fallback for:

- Local development with n8n-mock
- Platform-managed n8n with a single router workflow
- Legacy helpers without explicit webhook configuration

---

### Egress Proxies

The platform includes two proxy services for secure external API access from helpers.

#### Slack Proxy (`@temir/slack-proxy`)

Validates Run Tokens and forwards requests to Slack APIs only.

| Variable             | Type   | Default                                 | Description         |
| -------------------- | ------ | --------------------------------------- | ------------------- |
| `PORT`               | number | `4101`                                  | HTTP server port    |
| `RUN_TOKEN_JWKS_URL` | string | `http://api:4000/v1/internal/keys/jwks` | JWKS endpoint       |
| `INTERNAL_API_TOKEN` | string | **Required**                            | Internal auth token |

**Hardcoded settings:**

- Allowed domains: `slack.com`, `files.slack.com`, `hooks.slack.com`, `slack-edge.com`, `slack-msgs.com`
- Rate limit: 60 requests/minute per IP

#### HTTP Proxy (`@temir/http-proxy`)

General-purpose HTTP egress proxy with domain allowlist enforcement.

| Variable              | Type    | Default                                 | Description                                  |
| --------------------- | ------- | --------------------------------------- | -------------------------------------------- |
| `PORT`                | number  | `4102`                                  | HTTP server port                             |
| `RUN_TOKEN_JWKS_URL`  | string  | `http://api:4000/v1/internal/keys/jwks` | JWKS endpoint                                |
| `INTERNAL_API_TOKEN`  | string  | **Required**                            | Internal auth token                          |
| `MAX_BODY_BYTES`      | number  | `1000000`                               | Max request/response body (1MB)              |
| `DEFAULT_TIMEOUT_MS`  | number  | `10000`                                 | Request timeout (10s)                        |
| `ALLOW_INSECURE_HTTP` | boolean | `false`                                 | Allow non-HTTPS requests (**never in prod**) |

**Hardcoded settings:**

- Rate limit: 120 requests/minute per IP
- Domain restrictions enforced via Run Token's `allow_domains` claim

---

## Environment-Specific Configurations

### Development (Local/Hybrid)

```bash
# Infrastructure in Docker, apps local
NODE_ENV=development
CONTROL_DB_URL=postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control
LEDGER_DB_URL=postgres://temir_ledger_user:temir_ledger_pass@localhost:5433/temir_ledger
TEMPORAL_ADDRESS=localhost:7233
HOST_CONTROLLER_DRY_RUN=true
K8S_ENABLED=false
OTEL_ENABLED=false
```

### Staging

```bash
NODE_ENV=production
LOG_LEVEL=debug
SENTRY_ENVIRONMENT=staging
SENTRY_TRACES_SAMPLE_RATE=0.5
HOST_CONTROLLER_DRY_RUN=false
K8S_ENABLED=true
```

### Production

```bash
NODE_ENV=production
LOG_LEVEL=info
SENTRY_ENVIRONMENT=production
SENTRY_TRACES_SAMPLE_RATE=0.1
HOST_CONTROLLER_DRY_RUN=false
K8S_ENABLED=true
K8S_IN_CLUSTER=true
```

---

## Security Best Practices

### 1. Secrets Management

**DO:**

- Use secrets managers (HashiCorp Vault, K8s Secrets, Infisical)
- Inject secrets at runtime via environment variables
- Use encrypted .env files for Docker Compose deployments
- Rotate secrets regularly

**DON'T:**

- Commit secrets to version control
- Log secrets in plaintext
- Use development keys in production
- Share secrets across environments

### 2. Key Rotation

| Secret Type             | Rotation Frequency | Notes                        |
| ----------------------- | ------------------ | ---------------------------- |
| `RUN_TOKEN_PRIVATE_KEY` | Quarterly          | Requires coordinated rollout |
| `INTERNAL_API_TOKEN`    | Monthly            | Can hot-swap                 |
| `STRIPE_*`              | On compromise      | Stripe dashboard             |
| `SLACK_*`               | On compromise      | Slack app dashboard          |

### 3. Access Control

- Production secrets: Platform team only
- Staging secrets: Engineering team
- Development secrets: All developers (use test/sandbox credentials)

---

## Secrets Management

### Kubernetes Secrets

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: temir-api-secrets
  # Create Secrets in the same namespace as the Helm release (e.g. temir-production / temir-staging).
  namespace: temir-production
type: Opaque
stringData:
  RUN_TOKEN_PRIVATE_KEY: |
    -----BEGIN PRIVATE KEY-----
    ...
    -----END PRIVATE KEY-----
  STRIPE_SECRET_KEY: sk_live_...
  INTERNAL_API_TOKEN: ...
```

### Kubernetes Secrets (Helm workflow)

The Temir Helm chart references Secrets by **name** (via `envFrom.secretRef`). Create/update them in the
target namespace before deploying.

Recommended (repeatable, MVP-friendly):

- Use `scripts/deploy/apply-k8s-secrets.sh` with a git-ignored secrets directory (see `scripts/deploy/README.md`).

Production-grade GitOps alternative:

- Use FluxCD + SOPS (age) so secrets are encrypted in Git (see `docs/deployment/gitops-flux-sops.md`).

### Infisical (Optional)

Open-source secrets manager that can run self-hosted:

```bash
# Install Infisical CLI
curl -1sLf 'https://dl.cloudsmith.io/public/infisical/infisical-cli/setup.deb.sh' | sudo -E bash
sudo apt-get install infisical

# Use Infisical to inject env vars for local tooling, or to drive your secret creation workflow.
# For production GitOps, prefer FluxCD + SOPS (age).
```

### GitHub Actions

Use GitHub Actions secrets for CI/CD:

```yaml
env:
  STRIPE_SECRET_KEY: ${{ secrets.STRIPE_SECRET_KEY }}
  SENTRY_AUTH_TOKEN: ${{ secrets.SENTRY_AUTH_TOKEN }}
```

---

## Validation & Troubleshooting

### Startup Validation

The API performs startup validation for critical configuration:

```typescript
// Fails fast in production if missing
if (isProduction && !RUN_TOKEN_PRIVATE_KEY) {
  throw new Error('FATAL: RUN_TOKEN_PRIVATE_KEY must be configured');
}
```

### Health Check Endpoints

| Service    | Endpoint      | Purpose             |
| ---------- | ------------- | ------------------- |
| API        | `GET /health` | API liveness        |
| Host agent | `GET /health` | Host agent liveness |

### Common Issues

| Symptom                 | Likely Cause               | Solution                                  |
| ----------------------- | -------------------------- | ----------------------------------------- |
| API won't start         | Missing `CLERK_ISSUER_URL` | Set Clerk configuration                   |
| Run tokens rejected     | Wrong `RUN_TOKEN_ISSUER`   | Ensure API and host agent use same issuer |
| DB connection failed    | Wrong connection string    | Check `CONTROL_DB_URL` format             |
| Stripe webhooks failing | Wrong webhook secret       | Verify `STRIPE_WEBHOOK_SECRET`            |
| K8s jobs not created    | `K8S_ENABLED=false`        | Enable K8s or use dry-run mode            |

### Debug Mode

For detailed logging during troubleshooting:

```bash
LOG_LEVEL=debug
OTEL_LOG_LEVEL=debug
```

---

## Quick Reference Card

```bash
# Minimum required for local development
NODE_ENV=development
CLERK_ISSUER_URL=https://your-instance.clerk.accounts.dev
CLERK_SECRET_KEY=sk_test_xxx
CONTROL_DB_URL=postgres://postgres:postgres@localhost:5432/postgres
TEMPORAL_ADDRESS=localhost:7233
INTERNAL_API_TOKEN=dev-token
```

```bash
# Additional for full functionality
STRIPE_SECRET_KEY=sk_test_xxx
STRIPE_PUBLISHABLE_KEY=pk_test_xxx
SLACK_CLIENT_ID=xxx
SLACK_CLIENT_SECRET=xxx
SLACK_SIGNING_SECRET=xxx
SLACK_REDIRECT_URI=http://localhost:4000/v1/slack/oauth/callback
CONSOLE_URL=http://localhost:3000
```

---

**Last Updated**: December 2025  
**Maintainer**: Platform Team
