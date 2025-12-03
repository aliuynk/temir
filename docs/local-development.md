Status: Active
Owner: Platform / DevEx

## Local Development & Testing Runbook

This document describes how to “wake up” the platform for day‑to‑day development and testing,
using a **hybrid** approach:

- **Infra in Docker**: Postgres, Temporal, n8n-mock, Host Agent (and optionally Kong/Slack proxy).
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
cd /Users/mac/PhpstormProjects/AgentCommons
pnpm install
```

---

## One‑Time Database Setup

1. **Start Postgres via Docker:**

```bash
docker-compose up -d postgres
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

## Normal Dev Flow (Hybrid: Infra in Docker, Apps Local)

### 1. Start infrastructure services

From the repo root:

```bash
docker-compose up -d postgres temporal n8n-mock host-agent
```

- **postgres**: core DB (`app_control`, `app_ledger`)
- **temporal**: workflow engine
- **n8n-mock**: local stand‑in for an n8n Level‑1 workflow, reachable inside Docker at
  `http://n8n-mock:5679/webhook/run`
- **host-agent**: Go agent that receives `/runs` from Temporal and calls `N8N_WEBHOOK_URL`

Health checks:

```bash
curl http://localhost:4200/health    # host-agent
```

The host agent expects:

- `API_BASE_URL` – base URL for the control-plane API (e.g., `http://host.docker.internal:4000` in hybrid mode).
- `INTERNAL_API_TOKEN` – shared internal token used to authenticate to internal API routes (receipts, JWKS).
- `RUN_TOKEN_JWKS_URL` – URL of the control-plane JWKS endpoint for Run Token verification (defaults to `http://localhost:4000/v1/internal/keys/jwks`).
- `RUN_TOKEN_JWKS_CACHE_TTL_SECONDS` – how long JWKS keys are cached in-memory (default `300`).
- `N8N_WEBHOOK_URL` – n8n Level-1 webhook URL (e.g., `http://n8n-mock:5679/webhook/run`).
- `N8N_HMAC_SECRET` – shared secret for signing `X-AC-Signature` HMAC sent to n8n webhooks.

### 2. Run the API locally

In a new terminal:

```bash
cd /Users/mac/PhpstormProjects/AgentCommons
pnpm --filter @ac/api dev
```

This starts the NestJS API on `http://localhost:4000` with:

- `v1` prefix (`/v1/health`, `/v1/runs`, etc.)
- Connections to Postgres at `postgres://postgres:postgres@localhost:5432/...` (the Docker Postgres)
- Temporal client pointed at `localhost:7233` (Temporal container)

Health:

```bash
curl http://localhost:4000/v1/health
```

> **Note**: In hybrid mode the host agent should be configured with `API_BASE_URL=http://host.docker.internal:4000`
> so it can call the locally running API from inside the container. If you prefer to keep
> `API_BASE_URL=http://api:4000`, then you must run the API in Docker instead (see “Full Docker mode” below).

### 3. Run the Temporal worker locally

In another terminal:

```bash
cd /Users/mac/PhpstormProjects/AgentCommons
pnpm --filter @ac/temporal-worker dev
```

This:

- Connects to Temporal at `temporal:7233` / `localhost:7233`.
- Listens on `runs.default` queue.
- Orchestrates run lifecycle:
  - marks runs as `running`
  - dispatches to host agent
  - finalizes status
  - triggers ledger posting via the API.

You should see logs when runs are started and completed.

### 4. Run the web UI (Console, Hosted, etc.)

In another terminal:

```bash
cd /Users/mac/PhpstormProjects/AgentCommons
pnpm --filter @ac/web dev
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
  - Shows `ac.receipt.v1` JSON containing steps, costs, and host information.

### 3. Optional backend verifications

- **Runs + events in DB:**

```bash
psql postgres://postgres:postgres@localhost:5432/postgres \
  -c "select * from app_control.runs order by created_at desc limit 3"

psql postgres://postgres:postgres@localhost:5432/postgres \
  -c "select * from app_control.run_events order by created_at desc limit 5"
```

- **Receipts:**

```bash
psql postgres://postgres:postgres@localhost:5432/postgres \
  -c "select * from app_control.receipts order by created_at desc limit 3"
```

- **Ledger entries:**

```bash
psql postgres://postgres:postgres@localhost:5432/postgres \
  -c \"select * from app_ledger.ledger_entries order by ts desc limit 5\"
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
psql postgres://postgres:postgres@localhost:5432/postgres \
  -c "select * from app_control.slack_installations limit 3"

psql postgres://postgres:postgres@localhost:5432/postgres \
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
psql postgres://postgres:postgres@localhost:5432/postgres \
  -c "select * from app_control.runs where surface = 'slack' order by created_at desc limit 3"

psql postgres://postgres:postgres@localhost:5432/postgres \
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
    "helperId": "invoice-helper",
    "surface": "api",
    "inputs": {
      "invoice-pdf": {"presigned_url": "https://example.com/demo.pdf", "sha256": "demo"},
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
docker-compose build api
docker-compose up -d postgres temporal n8n-mock api host-agent
```

Health:

```bash
curl http://localhost:4000/v1/health
```

In this mode:

- `API_BASE_URL` for host-agent can stay `http://api:4000` (service name inside the network).
- Web can still run locally with `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000`.

### 2. Slack/Kong (when you need them)

When you are ready to validate Slack and gateway integration:

```bash
docker-compose up -d slack-proxy kong
```

- `slack-proxy` will handle Slack events, verify signatures, and forward to the API.
- `kong` will front the API and Slack proxy according to `apps/gateway/kong.yaml`.

For the initial Console/n8n vertical slice, these are optional.

---

## Teardown

When you’re done with a dev session:

- Stop local processes (API, Temporal worker, web) with `Ctrl+C`.
- Stop infra containers:

```bash
docker-compose down
```

If you want to keep Postgres state between sessions, avoid `make migrate_clean` or deleting `pgdata` volume.

---

## UI Development with Storybook

For working on the shared UI components (`@ac/ui`), we use **Storybook** for isolated development and visual testing.

### Starting Storybook

From the repository root:

```bash
pnpm --filter @ac/ui storybook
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
  - Ensure `pnpm --filter @ac/api dev` is running (hybrid mode) or `docker-compose up -d api` (full Docker).
  - Check API logs (terminal or `docker logs agentcommons-api-1` in full Docker mode).

- **Console Runner errors “Install not registered” / “Helper version not found”**
  - Confirm `make seed-console` ran successfully.
  - Inspect `app_control.installs` and `app_control.helper_versions` via `psql`.

- **Temporal worker seems idle**
  - Check that the worker dev process is running (`pnpm --filter @ac/temporal-worker dev`).
  - Confirm Temporal container is up (`docker ps | grep temporal`) and address matches `TEMPORAL_ADDRESS`.

- **Host agent cannot reach API**
  - In hybrid mode, ensure `API_BASE_URL` is `http://host.docker.internal:4000` in `docker-compose.yml`.
  - In full Docker mode, ensure `API_BASE_URL` is `http://api:4000` and API container is running.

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
pnpm --filter @ac/web test

# Run API Tests
pnpm --filter @ac/api test
```
