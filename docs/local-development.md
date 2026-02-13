Status: Active
Owner: Platform / DevEx

## Local Development & Testing Runbook

This document describes how to “wake up” the platform for day‑to‑day development and testing,
using a **hybrid** approach:

- **Infra in Docker**: Postgres (control + ledger), Temporal, MinIO, n8n-mock (and optionally Kong/Slack proxy).
- **Application code local**: NestJS API, Temporal worker, Next.js web.

This gives fast iteration on product code while keeping infra close to production.

---

## Prerequisites

- **Docker Desktop** (or equivalent) running.
- **Node.js** (>= 20, ideally latest LTS 20 or 22) with **corepack** enabled.
  - The repo pins `pnpm@10.22.0` via the `"packageManager"` field in `package.json`.
  - From the repo root you can activate it with:

    ```bash
    corepack enable
    corepack prepare pnpm@10.22.0 --activate
    pnpm -v   # should show 10.22.0
    ```

- **Go** (>= 1.22) for local development of the host agent if desired.

From the repo root:

```bash
cd /path/to/temir
pnpm install
```

---

## One‑Time Database Setup

1. **Start Postgres via Docker:**

```bash
docker compose up -d postgres-control postgres-ledger
```

2. **Apply Flyway migrations:**

```bash
make migrate
```

This creates the `app_control` and `app_ledger` schemas with all tables. Warnings about schemas
or `pgcrypto` already existing are expected on re‑runs.

3. **Seed the Console demo helper:**

```bash
make seed-console
make seed-hosted
```

This inserts:

- `demo-tenant` in `app_control.tenants`
- `invoice-helper` and `slack-summarizer` in `helpers` and `helper_versions` with manifests aligned to the UI
- `inst_console_invoice` and `inst_console_slack_summarizer` in `installs` (surface `console`)
- `inst_hosted_invoice` in `installs` (surface `hosted`)
- `ha_demo_invoice` in `hosted_apps` with subdomain `demo-invoice` and price metadata

The seed is idempotent; you can re-run it safely.

### 4. Database Migrations

The project uses **Flyway** for database migrations. The schema is defined in `db/migrations/*.sql`.

To apply migrations:

```bash
make migrate
```

This runs a Docker container to apply the SQL migrations to your local Postgres instance.

---

## Daily Start + Pre‑Push Checklist

Use this section as your repeatable workflow before every push.

### 1) Raise the local stack (hybrid mode)

From repo root:

```bash
pnpm turbo run build --filter='./packages/*'
make infra-up
make migrate
make seed-console
make seed-hosted
```

The package build step is required because API/worker import workspace packages from `packages/*/dist`.

Then run apps in separate terminals:

```bash
make dev-api
make dev-worker
make dev-web
```

Quick health check:

```bash
curl http://localhost:4000/health
```

### 2) Run full pre-push gate (CI parity)

From repo root:

```bash
pnpm format
pnpm format:check
pnpm lint
pnpm turbo run build --filter='./packages/*'
pnpm turbo run typecheck
pnpm --filter @temir/api test:coverage
pnpm --filter @temir/web test
pnpm turbo run build test --filter='./packages/*'
pnpm exec spectral lint openapi/openapi.yaml --ruleset .spectral.yaml --fail-severity error
pnpm --filter @temir/api-client generate && git diff --exit-code
(cd apps/host-agent && go mod verify && go vet ./... && go build -v -o host-agent . && go test -v -race -coverprofile=coverage.out ./...)
```

If all commands pass, push safely.

---

## Normal Dev Flow (Hybrid: Infra in Docker, Apps Local)

### 1. Start infrastructure services

From the repo root:

```bash
make infra-up
```

- **postgres-control**: control DB (`app_control` schema)
- **postgres-ledger**: ledger DB (`app_ledger` schema)
- **temporal**: workflow engine
- **minio**: S3-compatible storage for uploads
- **n8n-mock**: local stand‑in for an L1 webhook target, exposed on `http://localhost:5679` (e.g. `/webhook/invoice`, `/webhook/summarize`)

If you want to run infra without Make:

```bash
docker compose up -d postgres-control postgres-ledger temporal temporal-ui minio n8n-mock
```

### 2. Run the API locally

In a new terminal:

```bash
cd /path/to/temir
pnpm --filter @temir/api dev
```

This starts the NestJS API on `http://localhost:4000` with:

- `v1` prefix for API routes (`/v1/runs`, etc.)
- Versionless health route (`/health`) for stable infra probes
- Control DB at `postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control`
- Ledger DB at `postgres://temir_ledger_user:temir_ledger_pass@localhost:5433/temir_ledger`
- Temporal client pointed at `localhost:7233` (Temporal container)

Health:

```bash
curl http://localhost:4000/health
```

> **Note**: In hybrid mode the host agent should be configured with `API_BASE_URL=http://host.docker.internal:4000`
> so it can call the locally running API from inside the container. If you prefer to keep
> `API_BASE_URL=http://api:4000`, then you must run the API in Docker instead (see “Full Docker mode” below).

### 3. Run the Temporal worker locally

In another terminal:

```bash
cd /path/to/temir
pnpm --filter @temir/temporal-worker dev
```

This:

- Connects to Temporal at `temporal:7233` / `localhost:7233`.
- Listens on `runs.default` queue.
- Orchestrates run lifecycle:
  - marks runs as `running`
  - dispatches L1 external webhooks directly
  - dispatches L2 runs via Host Controller → Kubernetes Jobs (when configured)
  - finalizes status
  - triggers ledger posting via the API.

You should see logs when runs are started and completed.

### 4. Run the web UI (Console, Hosted, etc.)

In another terminal:

```bash
cd /path/to/temir
pnpm --filter @temir/web dev
```

This starts Next.js on `http://localhost:3000`. By default the web app uses:

- `NEXT_PUBLIC_API_BASE_URL = http://localhost:4000`

so it talks directly to the locally running API.

---

## Testing the Console → n8n Vertical Slice

### 1. Open the Console helpers list

In your browser:

```text
http://localhost:3000/console/helpers
```

You should see the `Invoice Helper` card seeded by `make seed-console`.

### 2. Run the helper in Console Runner

Navigate to:

```text
http://localhost:3000/console/helpers/invoice-helper
```

Steps:

- Fill out the manifest‑driven form:
  - Upload a small PDF for `Invoice PDF`.
  - Set `Vendor name`, `Currency`, etc.
- Click **“Run helper”**.

Expected behavior:

- Status pill moves `Idle → Running → Succeeded`.
- Events timeline shows state transitions (`pending`, `running`, `succeeded`, and any errors if they occur).
- Result card shows:
  - `Run ID`, `Status`, `Created` time, `Price`, `Surface`.
  - Outputs panel with `draft_bill_id`, `amount_total`, `confidence`, etc. (from n8n-mock).
- Receipt section:
  - Shows `temir.receipt.v1` JSON containing steps, costs, and host information.

### 3. Optional backend verifications

- **Runs + events in DB:**

```bash
psql postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control \
  -c "select * from app_control.runs order by created_at desc limit 3"

psql postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control \
  -c "select * from app_control.run_events order by created_at desc limit 5"
```

- **Receipts:**

```bash
psql postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control \
  -c "select * from app_control.receipts order by created_at desc limit 3"
```

- **Ledger entries:**

```bash
psql postgres://temir_ledger_user:temir_ledger_pass@localhost:5433/temir_ledger \
  -c "select * from app_ledger.ledger_entries order by ts desc limit 5"
```

---

## Testing the Slack → Helper Vertical Slice

Once Slack credentials and the `slack-summarizer` demo installation are configured (see
`db/seeds/console-demo.sql` and `docs/slack-integration.md`), you can exercise the
Slack surface end-to-end.

### 1. Verify Slack installation

- Confirm a row exists in `app_control.slack_installations` for your workspace.
- Confirm a `slack_helper_installs` row linking `slack-summarizer` to that installation.

```bash
psql postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control \
  -c "select * from app_control.slack_installations limit 3"

psql postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control \
  -c "select * from app_control.slack_helper_installs limit 3"
```

### 2. Trigger a run from Slack

- In your Slack workspace, in any channel where the app is installed:
  - Type the configured slash command (e.g. `/summarize`) with the required arguments,
    or mention the bot in a thread depending on how the helper is configured.

Expected behavior:

- The bot responds with a “processing” message and then a final message containing:
  - Summary text.
  - A **View Receipt** link that points back to the web Console.

### 3. Validate receipts and ledger

- Follow the **View Receipt** link and confirm:
  - Surface is `slack`.
  - Steps include a Slack-specific step and any external calls.
  - Costs match the configured pricing for `slack-summarizer`.

- In Postgres, verify the run and ledger entries:

```bash
psql postgres://temir_control_user:temir_control_pass@localhost:5432/temir_control \
  -c "select * from app_control.runs where surface = 'slack' order by created_at desc limit 3"

psql postgres://temir_ledger_user:temir_ledger_pass@localhost:5433/temir_ledger \
  -c "select * from app_ledger.ledger_entries order by ts desc limit 5"
```

The sum of debits and credits for a given `run_id` should be zero (double-entry invariant).

---

## Testing the API → Helper Vertical Slice

The API surface allows you to run helpers programmatically while still producing the same
receipts and ledger entries.

### 1. Start a run via API

With the API running on `http://localhost:4000` and the demo tenant seeded, you can start
an API run (for example, using `invoice-helper`) with:

```bash
curl -X POST "http://localhost:4000/v1/runs" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <YOUR_DEV_JWT>" \
  -d '{
    "tenantId": "demo-tenant",
    "installId": "inst_console_invoice",
    "helperId": "invoice-helper",
    "helperVersion": "0.7.0",
    "source": "n8n",
    "priceMinor": 50,
    "surface": "api",
    "inputs": {
      "invoice-pdf": {"presigned_url": "https://example.com/demo.pdf", "sha256": "sha256:demo"},
      "vendor-name": "ACME",
      "currency": "USD"
    }
  }'
```

This should return a `runId` and initial status.

### 2. Poll run status and fetch receipt

```bash
curl "http://localhost:4000/v1/runs/<RUN_ID>?tenantId=demo-tenant" \
  -H "Authorization: Bearer <YOUR_DEV_JWT>"

curl "http://localhost:4000/v1/receipts?runId=<RUN_ID>&tenantId=demo-tenant" \
  -H "Authorization: Bearer <YOUR_DEV_JWT>"
```

Confirm:

- Surface is `api`.
- Inputs and outputs align with the manifest.
- Costs and royalties are populated.

### 3. Backend checks

Use the same `runs`, `receipts`, and `ledger_entries` queries as above to confirm:

- The run exists with `surface = 'api'`.
- A receipt row exists for the `run_id`.
- Ledger entries balance to zero for that `run_id`.

---

## Full Docker Mode (Optional)

Once the local/hybrid path is stable, you may want to run everything (including API) in Docker,
e.g. for CI or a more production-like smoke test.

### 1. API in Docker

The `api` service in `docker-compose.yml` builds from `Dockerfile.api` and should now succeed:

```bash
docker compose --profile services build api
docker compose up -d postgres-control postgres-ledger temporal temporal-ui minio n8n-mock
docker compose --profile services up -d api http-proxy slack-proxy
```

Health:

```bash
curl http://localhost:4000/health
```

In this mode:

- Web can still run locally with `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000`.

### 2. Slack/Kong (when you need them)

When you are ready to validate Slack and gateway integration:

```bash
docker compose --profile gateway up -d kong
```

- `slack-proxy` will handle Slack events, verify signatures, and forward to the API.
- `kong` will front the API and Slack proxy according to `apps/gateway/kong.yaml`.

For the initial Console/n8n vertical slice, these are optional.

---

## Local Kubernetes (k3d + Helm) (Optional, recommended for infra/Helm work)

Use this when you want to **reproduce the same Helm install/upgrade loop** you’ll use in production and validate:

- Ingress wiring (`ingress.className: nginx`)
- Nodepool isolation: runner Jobs cannot starve platform pods
- Secrets layout + `envFrom.secretRef` wiring

This is intentionally separate from the daily “hybrid” loop because it’s slower and more operationally heavy.

### One-time init

```bash
make k8-local-init
```

Fill required local secrets in:

- `.tmp/secrets/k8s/local/temir-api-secrets.env` (`CLERK_ISSUER_URL`)
- `.tmp/secrets/k8s/local/temir-web-secrets.env` (`CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`)

Add local ingress hosts to `/etc/hosts` (as printed by the script).

### Bring up local dependencies + seed data

When running the worker in Kubernetes, the demo manifests must not use `localhost` webhook URLs.
Use the k8s-local seed:

```bash
make infra-up
make migrate
make seed-console-k8-local
make seed-hosted
```

### Create/start cluster + deploy chart

```bash
make k8-local-up
make k8-local-deploy
```

Verify:

```bash
make k8-local-status
```

### Important Next.js nuance (build-time env)

The web image bakes `NEXT_PUBLIC_*` into the client bundle at **build time** (`Dockerfile.web`).
`make k8-local-deploy` builds the web image using `.tmp/secrets/k8s/local/temir-web-secrets.env` to keep this consistent.

---

## Teardown

When you’re done with a dev session:

- Stop local processes (API, Temporal worker, web) with `Ctrl+C`.
- Stop infra containers:

```bash
docker compose down
```

If you want to keep Postgres state between sessions, avoid `make migrate_clean` or deleting `pgdata` volume.

If you used the local k3d cluster:

```bash
make k8-local-down
```

---

## UI Development with Storybook

For working on the shared UI components (`@temir/ui`), we use **Storybook** for isolated development and visual testing.

### Starting Storybook

From the repository root:

```bash
pnpm --filter @temir/ui storybook
```

This starts Storybook on `http://localhost:6006`.

### What is Storybook?

Storybook allows you to:

- **Develop UI components in isolation** without running the full Next.js app
- **Document component props and variants** with auto-generated docs
- **Visually test components** across different states and configurations
- **Share component demos** with designers and stakeholders

### Workflow

1. **Create a component** in `packages/ui/src/components/ui/[component-name].tsx`
2. **Export it** in `packages/ui/src/index.tsx`
3. **Create a story** in `packages/ui/src/components/ui/[component-name].stories.tsx`
4. **View in Storybook** at `http://localhost:6006`

Example story structure:

```tsx
// packages/ui/src/components/ui/button.stories.tsx
import type { Meta, StoryObj } from '@storybook/react';
import { Button } from './button';

const meta = {
  title: 'UI/Button',
  component: Button,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { children: 'Button', variant: 'default' },
};

export const Destructive: Story = {
  args: { children: 'Delete', variant: 'destructive' },
};
```

See `packages/ui/README.md` for more details.

---

## Troubleshooting Checklist

- **`curl http://localhost:4000/health` fails**
  - Ensure `pnpm --filter @temir/api dev` is running (hybrid mode) or `docker compose --profile services up -d api` (full Docker).
  - Check API logs (terminal or `docker logs temir-api-1` in full Docker mode).

- **Console Runner errors “Install not registered” / “Helper version not found”**
  - Confirm `make seed-console` ran successfully.
  - Inspect `app_control.installs` and `app_control.helper_versions` via `psql`.

- **Temporal worker seems idle**
  - Check that the worker dev process is running (`pnpm --filter @temir/temporal-worker dev`).
  - Confirm Temporal container is up (`docker ps | grep temporal`) and address matches `TEMPORAL_ADDRESS`.

- **Host agent cannot reach API**
  - Host agent is not required for the default L1 path. If you are explicitly testing BYOH/legacy host-agent dispatch, verify `API_BASE_URL` and `RUN_TOKEN_JWKS_URL` point at a reachable API.

By following this runbook you can reliably “wake up” the platform, iterate quickly on API/worker/web,
and exercise the full Console → n8n → receipts/ledger vertical slice in a way that scales with the codebase.

---

## Running Tests

We have a comprehensive testing suite. See `docs/testing.md` for full details.

**Quick Commands:**

```bash
# Run all tests
pnpm test

# Run Web Unit Tests
pnpm --filter @temir/web test

# Run API Tests
pnpm --filter @temir/api test
```
