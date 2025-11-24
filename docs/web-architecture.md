Status: Active
Owner: Web

# Web UI Architecture

## Overview

The `apps/web` application is a Next.js 16 project that serves two distinct "surfaces" for different user personas:

1.  **Marketplace (Public)**: The public-facing App Store for AI helpers.
2.  **Console (Private)**: The authenticated dashboard for Builders and Admins.
3.  **Hosted/Embed (End-user)**: White-label/iframe surfaces that run helpers via the same manifest pipeline.

### Current Implementation Snapshot

- **Run engine**: Shared across Console and Hosted/Embed via `apps/web/src/features/run-engine/use-run-engine.ts` (centralized payload construction, polling, status/error handling, price labels).
- **Manifest-driven UI**: `ManifestForm` renders inputs from the manifest; `ResultsViewer` renders outputs using the declared manifest schema plus any additional backend fields. File upload orchestration is not yet implemented (planned: presigned upload + redaction hints).
- **Marketplace**: List/detail pages backed by the catalog API and the canonical `MarketplaceHelper` shape. Some historic components/tests have been realigned to manifest-backed data only.
- **Surfaces parity**: Console and Hosted/Embed now use the same run lifecycle; Slack/Notion remain planned (API/proxy pieces exist).
- **API client**: Calls go through `@ac/api-client`, which validates responses against `@ac/schemas` at runtime to catch drift early. Types are generated from `openapi/openapi.yaml` via `pnpm --filter @ac/api-client codegen` (openapi-typescript) and overlaid with runtime validation.
- **Data layer (client)**: SWR-based hooks standardize fetching/caching for catalog helpers, hosted apps, and console helpers (`useMarketplaceHelper[s]`, `useHostedApp`, `useConsoleHelper[s]`). Server routes can continue to use direct data fetch functions with Next.js caching when appropriate.

## 1. Surface Separation

We strictly separate these surfaces using Next.js Route Groups and Layouts to ensure distinct visual identities and security contexts.

### Marketplace (`/`)

- **URL**: Root path `/`
- **Target Audience**: Buyers, Public Visitors
- **Design**: High-impact, marketing-focused, "App Store" aesthetic.
- **Layout**: `apps/web/src/app/(marketplace)/layout.tsx`

### Console (`/console`)

- **URL**: `/console/*`
- **Target Audience**: Builders, Host Operators, Admins
- **Design**: Dense, functional, dashboard-style (Sidebars, Data Tables, Forms).
- **Layout**: `apps/web/src/app/console/layout.tsx`
- **Key Views**:
  - `/console/helpers` — helper list and Console Runner entry.
  - `/console/helpers/[helperId]` — manifest-driven Console Runner using the shared form engine.
  - `/console/runs/[runId]` — run + receipt viewer, showing status, raw outputs, events timeline, and receipt JSON.

### Hosted Apps (`/(hosted)/[subdomain]`)

- **URL**: `/{subdomain}` within the `(hosted)` group.
- **Target Audience**: End-users of white-label helpers.
- **Design**: Minimal, brandable surfaces that render manifest-driven forms and results.
- **Implementation**: Uses the same manifest form engine and run pipeline as Console, via `HostedRunner`.
- **Data source**: Looks up installs and manifests via `/hosted-apps/{subdomain}`.

### Embed (`/embed`)

- **URL**: `/embed`
- **Target Audience**: End-users interacting via embedded widgets on third-party sites.
- **Design**: Iframe-friendly surface that renders the shared manifest form and run output.
- **Implementation**: Uses `HostedRunner` with `surface="embed"` and is driven by query params (e.g., `subdomain` for hosted lookup).

### Run Engine (shared across surfaces)

- **Module**: `apps/web/src/features/run-engine/use-run-engine.ts`
- **Responsibilities**: Build run payload via injected builder, issue `createRun`, poll `getRun` with backoff slots, handle terminal states (`succeeded/failed/cancelled/refunded`), normalize errors, and expose a hook to surfaces.
- **Consumers**: Console runner, Hosted runner, Embed runner. Slack/Notion surfaces should reuse the same contract when added.

### Console Runner Outputs & Reuse

- **Policy**: Outputs shown in the Console Runner are first-class, reusable artifacts. Any output that appears in a run should be (a) re-used as an input to future runs, (b) exported or shared in a structured way, and (c) promotable into acceptance tests—without copy/paste or leaving the platform.
- **Stages**:
  - Stage 1: Re-run with the same inputs from a run detail view and provide copy/export actions on each output card (text, JSON, files).
  - Stage 2: “Use as input in new run” from an output card, with a minimal mapping UI between outputs and target helper inputs.
  - Stage 3: “Promote run to test case” so builders can turn real runs (inputs + outputs) into acceptance tests for their helpers.

## 2. Feature-Based Architecture

To ensure scalability as the application grows, we adopt a **Feature-Based Architecture**. Instead of grouping files by technical type (e.g., all components in one folder), we group them by **Domain Feature**.

### Directory Structure

```
apps/web/src/
├── app/                 # Next.js App Router (Pages & Layouts only)
│   ├── (marketplace)/   # Public routes
│   └── console/         # Private routes
├── features/            # Domain Logic & State
│   ├── auth/            # Authentication feature (AuthProvider, etc.)
│   ├── marketplace/     # Marketplace specific logic
│   ├── console/         # Console specific logic
│   ├── manifest-form/   # Shared manifest-driven form engine
│   └── hosted/          # Hosted + embed runners (reusing manifest form)
├── components/          # Shared UI Components (Generic)
├── lib/                 # Shared Utilities
└── types/               # Shared Types
```

### Rules

1.  **Features are Self-Contained**: A feature directory should contain its own components, hooks, and types if they are specific to that feature.
2.  **Shared UI**: Generic UI elements (Buttons, Cards, Inputs) MUST go into `packages/ui`.
    - We are actively migrating generic components from `apps/web` to `packages/ui` (e.g., `ThemeSwitcher`, `FilterGroup`).
    - Always check `packages/ui` before building a new generic component.
3.  **Colocation**: Keep code close to where it is used.

## 4. Status vs. Spec

- **Implemented**: Manifest-driven forms and outputs; shared run engine across Console/Hosted/Embed; catalog-backed marketplace list/detail; Clerk auth; theme system; OpenAPI-derived client types with runtime validation for runs/catalog/hosted.
- **Planned/Not yet implemented**: File upload orchestration (presigned URLs + redaction), SSE/WebSocket streaming for run updates, Slack/Notion interactive surfaces, resale/install flows, refunds/quarantine UI, ranking/reputation, extending OpenAPI coverage and codegen across all public endpoints.

## 3. API Access & Contracts

The web app does not call `fetch` directly for backend APIs. Instead it uses a shared API client:

- **Package**: `@ac/api-client` (`packages/api-client`)
- **Base URL**: derived from `NEXT_PUBLIC_API_BASE_URL`, with `/v1` appended if missing.
- **Responsibilities**:
  - Typed helpers for run lifecycle (`createRun`, `getRun`, `getRunReceipt`), aligned with `openapi/openapi.yaml` and the `RunsController` / `ReceiptController` in `apps/api`.
  - Catalog helpers (`getCatalogHelpers`, `getCatalogHelper`) backed by `CatalogController`.
  - Hosted app lookup (`getHostedAppBySubdomain`) backed by `HostedAppsController`.
  - Shared TypeScript types for run payloads and responses to keep UI, API, and Temporal in sync.

Feature modules in `apps/web` (Console, Hosted, Embed, future Marketplace) should import from `@ac/api-client` (via thin feature-specific wrappers) instead of issuing their own `fetch` calls. This keeps the web surfaces contract-driven and reduces drift as the API evolves.

## 3. Development Tooling

### Storybook (`packages/ui`)

We use **Storybook** for developing and documenting shared UI components in isolation.

- **Location**: `packages/ui/.storybook`
- **Run**: `pnpm --filter @ac/ui storybook`
- **Access**: `http://localhost:6006`
- **Purpose**: Develop, test, and document UI components without running the full Next.js application

See `packages/ui/README.md` and `docs/local-development.md` for detailed Storybook usage.
