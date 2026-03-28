Temir — The Ironclad Infrastructure for AI Agents
Version: 1.0 (Draft)
Date: December 26, 2025
Owner: You (Platform)
Project Name: Temir

0. One‑paragraph summary
   We’re building a multi‑surface App Store for AI helpers (“helpers”). A helper is a small app that does a specific job (e.g., “turn invoice PDFs into draft bills”). Buyers can run the same helper in Slack/Notion, on a white‑label subdomain, via an embed widget on their site, or by API. Each run generates a human‑readable, signed receipt (proof of what happened). Helpers are built from reusable parts (e.g., PDF reader, Xero connector). When a helper runs, the platform auto‑splits the revenue across everyone whose parts were used. Compute can run on our host, on a builder’s own host (BYOH), or on a partner host—and it all works with the same receipts, billing, and guardrails. MVP includes Level‑1 n8n integration so n8n creators can list their existing workflows as helpers—no plugin, no editor from us.
   Why we win: Trust (receipts), Monetization (auto‑royalties), Distribution (Slack/Hosted/Embed/API), and Openness (multi‑host) in one platform.

   Underlying problems we address:
   - Subscription bloat and “shelfware”: instead of many under‑used SaaS subscriptions, helpers are pay‑per‑run, so finance teams see spend tied directly to actual usage.
   - Prompt engineering is not for everyone: helpers package reliable AI prompts, tools, and workflows behind simple forms and buttons so end‑users don’t need to be experts.
   - Last‑mile integration pain: helpers bundle “what the AI should do” with “where the result should go” (Slack, CRM, accounting, etc.), avoiding custom glue code and brittle automations.
   - Safe sandbox for third‑party AI logic: external workflows and models run inside our controlled hosts and Tool Proxies with signed receipts, so companies can adopt them without pulling unknown code into their own infra.

   **Temir AI Vision: "One to Rule Them All"**
   Temir AI is the flagship orchestrator agent — a universal AI director that can interact with any kind of AI model (text, image, video, audio, 3D, interactive), orchestrate multi-model sessions in real-time (Director Mode), render outputs adaptively (Render Engine), and stream costs live (Live Receipt Stream). Every model invocation produces a receipt fragment, every cost is tracked in real-time, and every output is served in the most appropriate format. See `docs/temir-ai-vision.md` for the strategic north star and `docs/temir-ai.md` for the agent specification.

   **Status vs. Spec (Web/Console/Hosted)**
   - **Implemented (Core)**: Manifest-driven forms and outputs; shared run engine across Console and Hosted/Embed; catalog-backed marketplace list/detail; receipts/ledger in the run path; OpenAPI-derived client types with runtime validation for runs/catalog/hosted; seeds for console/hosted installs.
   - **Implemented (Nov 2024 — Phase 1)**:
     - ✅ **Tenant Isolation & RBAC** — Multi-tenancy with role-based access control (owner/admin/member/viewer), TenantGuard, permission decorators. See `docs/tenant-isolation.md`.
     - ✅ **Slack Surface** — Full OAuth install flow, slash commands, app mentions, DMs, interactive messages, button actions. See `docs/slack-integration.md`.
     - ✅ **SSE for Runs** — Real-time status updates via Server-Sent Events, per-run and tenant-wide streams, heartbeat mechanism. See `docs/sse-run-events.md`.
     - ✅ **File Upload Pipeline** — S3 presigned URLs, direct client upload, SHA-256 integrity hashes, tenant-scoped storage. See `docs/file-uploads.md`.

- **Implemented (Nov 2024 — Phase 2)**:
  - ✅ **Redis Pub/Sub for SSE** — Horizontal scaling via Redis event bus; auto-fallback to in-memory. See `docs/sse-run-events.md#horizontal-scaling-redis-pubsub`.
  - ✅ **Temporal Hardening** — Workflow retry policies, heartbeats, graceful cancellation, exponential backoff with jitter.
  - ✅ **CI/CD Pipeline** — GitHub Actions with lint, typecheck, tests, schema validation, Docker builds, Helm deploys. See `.github/workflows/`.
  - ✅ **Deployment Infrastructure** — Docker Compose and K8s manifests for Hetzner deployment. See `infra/`.
  - ✅ **Unit Test Coverage** — PolicyService (29 tests), Ledger Builder (25 tests), RunsService (lifecycle tests). See `docs/testing.md`.
  - ✅ **Stripe Payment Integration** — Full Stripe Connect for marketplace payouts, per-run payments, subscriptions, webhook handling, ledger reconciliation. See `docs/payments.md`.
  - **In progress/planned**: Notion surface, resale/install flows in UI, refunds/quarantine UI, ranking/reputation, broader OpenAPI coverage across all endpoints.
  - **Implementation tracking**: See `docs/implementation-status.md` for the single source of truth on what's built, in progress, and planned.
  - **Observability direction**: OpenTelemetry traces across API/Temporal/host-agent, structured logs with correlation IDs (`run_id`, `install_id`, `helper_id`, `surface`, `host_id`, `trace_id`), Prometheus/OTEL metrics for run health, and receipts as user-facing audit. See `docs/observability.md` for standards and checklist.

1. Goals & Non‑Goals
   Goals
   Trust by default: Every run produces a signed, human‑readable receipt.

IN: Level‑1 n8n integration (external webhook wrapper; full receipts, budgets, billing, refunds, rankings).

Fair incentives: Automatic per‑run royalties across composed parts.

Frictionless installs: One helper → many surfaces (Slack/Notion, hosted app, embed, API).

Open & portable: Multi‑host runtime (our cloud, their cloud, partner cloud).

Buyer safety: Guardrails to avoid credit burn, misuse, and data leakage.

IN: Quality gates: acceptance tests; canary; refunds; Quality Score ranking; quarantine.

DB Decision: 1 Postgres cluster, 2 logical DBs (app_control & app_ledger) with separate pools; split to separate clusters when thresholds trigger.

Non‑Goals
Not a general “chatbot platform.” Helpers are task apps with clear inputs/outputs.

Not infra‑heavy for creators. Builder Console is product‑level; BYOH is optional.

Not vendor lock‑in. Receipts, manifests, and APIs are portable.

2. Core Concepts (Glossary)
   Helper: The end‑product a buyer installs/uses (e.g., “Invoice Helper”).

Part: A reusable building block inside helpers (e.g., “PDF Reader”).

Builder: A person/team who publishes helpers or parts.

Buyer: A customer who installs/uses a helper.

Host: The runtime environment where helpers execute (ours, theirs, or partner).

Receipt: A signed, human‑readable report of a run (what, when, tools used, cost, who got paid).

Manifest: The helper’s contract: inputs, outputs, permissions, pricing, dependencies, redaction rules.

Run Token: A short‑lived token carried by each run that encodes budgets, timeouts, and allowed tools.

Actor: A stable end‑user identity across surfaces (Console/Slack/Hosted). Used for audit and for per‑user connector grants.

Connector: A first‑class integration surface (e.g., GA4, Notion, Xero). Connectors expose discovery APIs and Tool Proxy operations.

Connector Grant: A per‑actor OAuth2 authorization stored server‑side (tokens in Vault/secret store). Grants satisfy a helper’s declared connector permissions at runtime.

3. Personas
   Buyer Admin (Ops/Finance lead): Installs helpers, sets budgets/policies, reviews receipts.

Buyer User (Team member): Triggers helpers in Slack/Notion or via a hosted form.

Builder (Dev/Consultant): Creates helpers/parts, sets price, uploads tests, publishes.

Host Operator (Platform or Partner): Operates runtime capacity; provides keys to sign receipts.

4. User Experience (plain‑English storyboard)
   Marketplace: Browse helper cards. Click Invoice Helper.

Helper Page: See what it does, price, sample receipt, permissions. Click Add to Slack or Create Hosted App.

Slack: Approve standard permissions (commands, post messages, etc.).

Run in Slack: Type `/temir` → pick a helper → enter small inputs → run.
If the helper needs a file upload or a complex flow, Temir routes you to the Console (“continue in browser”).

Result: Bot replies “Draft bill created” + View Receipt link.

Receipt Page: Shows steps, cost, who got paid, redactions, Download PDF.

White‑label App (optional): Create yourbrand.temir.ai with an auto‑generated form; same helper, same receipts.

Embed (optional): Paste a <script> in your site to show the same helper form.

Builder Console: For creators—define inputs/outputs, permissions, price, tests; publish; view usage & payouts.

4.1) Another Experience Narrative
Buyer Journey
Browse marketplace → open helper detail → see sample receipt → Add to Slack.
In Slack: run `/temir` → pick helper → fill inputs → bot posts result + Console links (run + receipt).
Optionally: Hosted App at yourbrand.temir.ai (auto‑generated form) or Embed via <script>.
Builder Journey
New Helper → Source: External Workflow (n8n) → paste webhook URL + secret.
Define inputs/outputs (we auto‑generate form/API), set permissions, price, optional static splits.
Add 2–5 acceptance tests → run sandbox → preview receipt → Publish (canary 100 runs).
Track runs, quality score, payouts; update versions; rollback if needed.

5. “What exactly are we building?” (Feature list)
   Buyer‑facing
   Marketplace (search, filters, helper pages, sample receipts).

Slack/Notion install flows (standard OAuth).

Slack bot UX (slash command, message actions, result/receipt link).

Hosted App generator (white‑label subdomain + theming; auto form from inputs).

Embeddable widget (script tag) and Direct API.

Receipt viewer (HTML + Download PDF).

Spend/budget controls and refund requests.

Builder‑facing
Builder Console (create helper/part, inputs/outputs, permissions, price, dependencies, tests).

Publish pipeline (static checks → acceptance tests → golden checks → canary).

Usage, performance, and payout dashboards.

BYOH registration (optional) with host key management.

Platform‑level
Receipts (JSON + JWS signature, plus PDF rendering).

Auto‑royalties (split revenue to helper + all parts actually used).

Guardrails (run budgets/timeouts/token caps, dry‑run mode, network allow‑lists).

Policies (org‑level rules: banned connectors, schedules, residency).

Ranking & reputation (quality score, verified badges, host trust level).

Refunds/quarantine (protect buyers; auto de‑list low‑quality helpers).

5.1) Surfaces (Slack, Hosted, Embed, API, Console Runner)
Slack: OAuth install; commands/actions; result messages include View Receipt and contextual links.
Hosted App: one‑click creation; theme & logo; form auto‑built from inputs; runs show outputs & receipt link.
Embed: <script> injects an iframe; cross‑origin sandbox; communicates via postMessage.
API: POST /v1/runs with inputs; GET /v1/runs/{id} for outputs + receipt.
Console Runner: internal web UI inside our app where users can browse helpers, run them directly, inspect receipts, and (optionally) chain runs manually. Implemented as another surface on top of the same /v1/runs and receipt/ledger pipeline, primarily for builders and power users.

Console Runner — Outputs & Reuse Policy:
Outputs in the Console Runner are treated as first‑class, reusable artifacts. Any output that appears in a run should be (a) re‑usable as an input to future runs, (b) exportable or shareable in a structured way, and (c) promotable into acceptance tests—without copy/paste or leaving the platform.

Implementation is staged:

- Stage 1: re‑run with the same inputs and provide copy/export actions per output card.
- Stage 2: “use as input in new run” via a minimal mapping UI between outputs and target helper inputs.
- Stage 3: “promote run to test case” so builders can turn real runs into acceptance tests.

  5.2) White‑Label SaaS (Hosted Apps)
  Platform users can publish a white‑label site (subdomain or custom domain) that renders a manifest‑driven form for a helper (n8n/OpenAI/agent). End consumers use the site; the helper executes on our platform; signed receipts and payouts follow platform policy.

Entities
Hosted App: hosted_app_id, install_id, tenant_id, helper_id, subdomain|custom_domain, theme, price_minor, currency, published.
Install: ties helper to a surface (Slack/Hosted/Embed/API) with policies, secrets, and budgets.

Domains & Branding
Subdomain issued on publish (e.g., yourbrand.temir.ai); optional custom domain via DNS + TLS automation; theming stored with hosted app.

Form Generation
Forms are auto‑rendered from manifest.inputs with client/server validation; file inputs use pre‑signed URLs; redaction rules apply before logging in receipts.

Pricing & Commission
End consumer pays the platform user (Stripe Connect). We take a commission on this sale (application fee). Separately, each run books platform take and royalties per manifest (double‑entry ledger). Sale commission is distinct from run platform take.

Policy: Price Floors and Free Runs
Enforce resale.min_price_usd from manifest and a platform‑hosted minimum (e.g., POLICY_PLATFORM_MIN_USD). Optional: allow $0 on platform‑hosted via install‑level pricing modes and trial limits (POLICY_ALLOW_ZERO_PLATFORM_HOSTED=true). Free and trial runs are always builder‑sponsored: the per‑run price may be 0, but the helper still has a declared list price and the platform may still apply floors on other surfaces.

Execution Flow (Hosted)
End consumer submits form → (if priced) checkout → Run Orchestrator mints Run Token → Host executes helper via Tool Proxies → signed receipt stored → UI shows outputs + receipt link.

Receipts
Run Receipt (JSON + JWS + PDF) to the platform user, linked to run_id. Payment receipt/invoice to the end consumer (Stripe); payment linked to run_id for audit.

Refunds
Technical failures/timeouts → auto‑refund and ledger reversals linked to run_id; end‑consumer payment refunds handled via Stripe Connect webhooks.

Guardrails & Security
Per‑install budgets, timeouts, data classes; default‑deny egress with Tool Proxies; per‑install secrets in Vault; idempotency and retries per spec.

APIs (Hosted Apps)
POST /v1/installs/hosted — create hosted app (tenant/helper, price, domain/theme).
PATCH /v1/installs/hosted/{id}/domain — set custom domain (validation + TLS).
POST /v1/payments/checkout — start end‑consumer checkout (application fee to platform).
POST /v1/payments/webhooks — Stripe webhooks (payment success/refund → ledger).
POST /v1/runs — trigger run (surface, manifest id/version, price assertion).
GET /v1/runs/{id} — outputs + receipt link.

Config & Policy Flags
POLICY_PLATFORM_MIN_USD: platform‑hosted minimum price (USD).
POLICY_ALLOW_ZERO_PLATFORM_HOSTED: allow $0 hosted runs (requires quotas/caps).
Quotas: implemented via per‑install pricing mode (`install_pricing.mode = free|trial|paid`) and trial usage counters (`trial_runs_used`, `trial_credits_used_minor`) enforced before issuing Run Tokens.

Ledger Examples
Sale (end consumer → platform user): debit receivables:consumer; credit publisher revenue; credit platform application_fee.
Run (platform user → platform/royalties): debit receivables:platform_user; credit royalties and platform take.
Refunds: reversal entries linked to run_id and payment_id.

6. Hosting Modes (final decision)
   We support all three, with consistent receipts & payouts:
   Platform‑Hosted (default): We run compute in our Kubernetes.

Bring‑Your‑Own‑Host (BYOH): Builder runs a Host Agent in their cloud/on‑prem.

Partner‑Managed Host (PMH): Approved partner runs the host.

Host Levels (badges visible to buyers):
L1: Signed receipts (mandatory).

L2: Optional hardware attestation (stronger trust).

L3: Platform‑Hosted (full platform SLA).

7. n8n Level‑1 Integration — Full Spec (MVP)
   Builder flow: choose External Workflow (n8n) → paste webhook URL + secret → define IO schema → set price/splits → add tests → publish.
   Request → n8n
   Method/URL: POST to builder’s HTTPS webhook URL.
   Headers:
   Content-Type: application/json (or multipart for big files)
   X-Temir-Run-Id, X-Temir-Install-Id
   X-Temir-Run-Token (JWT with helper id/version, tenant_id, caps, expiry)
   X-Temir-Signature: sha256=<hex> (HMAC over raw body with shared secret)
   Idempotency-Key: <uuid> (retry safety)
   X-Temir-Deadline: <iso8601> (hard stop time)
   Body (JSON):
   {
   "helper": {"id":"invoice-helper","version":"0.7.0"},
   "run_id":"run_01HF...",
   "tenant_id":"acme-co",
   "inputs": {
   "invoice_pdf": {"presigned_url":"https://s3...","sha256":"8f2a..."},
   "vendor_id":"ACME"
   },
   "context": {"surface":"slack","user":{"id":"U123"},"locale":"en"},
   "constraints": {"max_budget_minor":50,"currency":"USD","max_duration_ms":30000,"max_model_tokens":100000}
   }
   Multipart: part payload (JSON) + file parts as needed; prefer pre‑signed URLs.
   Response ← n8n
   200 (success): { "status":"ok", "outputs":{...}, "execution_id":"64217", "notes":"...", "metrics":{"model_tokens":32100} }
   422 (business error): { "status":"error", "code":"INVALID_INPUT", "message":"..." } (non‑retry)
   429/503 (transient): { "status":"error", "code":"UPSTREAM_BUSY", "message":"..." } (retry once)
   Timeout: client‑side abort at X-Temir-Deadline.
   Security
   HMAC validation (constant‑time compare); reject if bad.
   Run Token verified by proxies & receipt service; allow‑list domain enforcement.
   Idempotency: duplicate Idempotency-Key → treat as replay/no‑op.
   Receipt (Level‑1) A single external step:
   {"name":"external_flow","system":"n8n","workflow_url":"https://xyz.n8n.cloud/webhook/invoice","execution_id":"64217","duration_ms":3100,"summary":"created draft bill"}
   Error normalization & refunds
   Mapping table in Appendix B; auto‑refund on timeouts/double‑fail; manual refunds on business errors.

7.1) OpenAI Workflow — Level-1

What we’re wrapping
A published OpenAI Agent Builder workflow (a versioned object with an ID) or an agent orchestrated directly with the Agents SDK. OpenAI’s Agent Builder lets creators visually compose multi-step workflows from nodes (agents, tools, control flow), then publish a workflow and deploy it either by passing the workflow ID into ChatKit or by exporting SDK code to run server-side. OpenAI Platform We invoke these workflows server-to-server using the Agents SDK / Responses API, not via ChatKit (ChatKit is for a creator’s own UI embedding). OpenAI+2OpenAI Platform+2
Builder flow (mirrors n8n)
New Helper → Source: External Workflow (OpenAI)

Provide Workflow ID + version (from Agent Builder publish), or a top-level Agent ID if you built with the Agents SDK instead. OpenAI Platform+1

Add OpenAI project API key (scoped; we store in Vault).

(Optional, recommended) Attach Actions OpenAPI schemas used by the workflow/agent so buyers see a permissions preview (domains/paths/methods, auth type). OpenAI Platform+1

Define inputs/outputs (we map these to the agent/workflow’s expected inputs), set price/splits, add 2–5 acceptance tests, then Publish (canary 100 runs).

Our call → OpenAI (how runs happen)
We call the published workflow/agent with the Agents SDK / Responses API, applying our caps: max tokens, timeout, retries. The request carries metadata (run_id, install_id) for audit. OpenAI Platform+1

If the workflow uses Actions (OpenAPI), those calls are executed on the OpenAI side per the provided schema/auth; we only show a pre-install preview of the declared surfaces. OpenAI Platform

Illustrative payload we send (conceptual)
{
"workflow*or_agent": { "id": "wf_abc123", "version": "3" },
"input": { "...mapped from manifest inputs..." },
"caps": { "max_tokens": 8000, "timeout_ms": 30000 },
"metadata": { "run_id": "run_01HF...", "install_id": "inst*..." }
}

Typical response we consume
{
"status": "ok",
"outputs": { "...typed outputs..." },
"usage": { "prompt_tokens": 1200, "completion_tokens": 600 },
"trace_id": "trc_abc123"
}

OpenAI’s platform provides observability/traces for agent/workflow execution; we persist any trace/run identifier it returns. OpenAI
Mapping inputs/outputs
In the Builder Console, creators define a typed IO schema (same as n8n). We map it to the workflow/agent inputs (e.g., “user content”, tool arguments) and validate on ingress.

Outputs are validated against the declared schema before we mark the run successful.

Security & policy (Level-1)
Secrets: Creator’s OpenAI key is stored in Vault, per helper/install.

Budgets & caps: Enforced by us (Run Token) and by request parameters (max_tokens, timeout).

Permissions preview for Actions: We render hostnames/paths/methods/auth based on OpenAPI schemas supplied by the builder. OpenAI Platform

Network: Execution occurs on OpenAI’s platform; we surface the declared Actions for transparency.

Receipt (what buyers see)
We record a single, verifiable step in the signed receipt:
{
"name": "openai_workflow",
"system": "openai",
"workflow_id": "wf_abc123",
"version": "3",
"declared_actions": ["crm.createLead","xero.createBill"],
"trace_id": "trc_abc123",
"duration_ms": 2870,
"summary": "Workflow produced draft bill D-8821",
"usage": { "prompt_tokens": 1200, "completion_tokens": 600 }
}

Costs: receipt shows our per-run price and token usage (from OpenAI).

Signature: same JWS signature as all receipts.

Refunds & quality
Auto-refund on timeouts/double-fail; manual refunds for business/content errors with receipt evidence.

Included in Quality Score (7-day success rate, p95 latency, cost/success).

MVP limits (transparent)
We don’t embed per-node timelines from Agent Builder in our receipt yet; instead we store any trace id the platform exposes so buyers can inspect runs in OpenAI’s dashboard or logs. OpenAI

We rely on builder-submitted schemas for the Actions preview (no official pull API for workflows’ OpenAPI schemas in docs at this time). OpenAI Platform+1

7.2) External HTTP Helper — Level-1

What we’re wrapping
Any deterministic HTTPS endpoint the builder owns (custom microservice, SaaS automation, on-prem API). We do not host their logic; we wrap it with manifests, budgets, receipts, and monetization. This is the fastest path for teams who already have “single purpose” APIs but do not want to learn n8n or OpenAI Workflows.

Builder flow
New Helper → Source: External HTTP

Provide:

- Base URL + path template (e.g., https://api.builder.com/v1/convert) and HTTP method (POST/GET/PATCH). Path/query segments can interpolate manifest inputs.
- Auth strategy: none, API key header, basic auth, Bearer token, or OAuth client credentials (we store secrets per install in Vault).
- Request template: JSON/XML/text body with handlebars-style placeholders for manifest inputs (we provide preview/validation).
- Optional header template (e.g., X-Customer: {{inputs.customer_id}}).
- Response mapping: describe how to extract manifest outputs from JSON (JSONPath) or text (regex).
- Error mapping: status code → { retryable, code, user_message } so refunds/receipts behave predictably.
- Network policy: declare domains the helper needs; Tool Proxies enforce default-deny.
- Acceptance tests (fixtures for both success & failure cases).

Run dispatch

1. Run Orchestrator issues Run Token with caps (domain allow-list, budget, duration).
2. Temporal Worker dispatches the HTTP request (optionally via Tool Proxy for strict egress enforcement):
   - Resolves path/template & headers.
   - Injects Vault secrets.
   - Enforces timeout (max 30s default) and payload size.
   - Records raw request/response metadata for receipts (header redaction rules apply).
3. Response normalization:
   - 2xx → parse JSON/text per mapping → outputs.
   - Non-2xx → consult error mapping; mark retryable if flagged; auto-refund if builder declared “technical failure”.

Security & policy

- HTTPS required; certificate validation enforced.
- Run Token scoped allow-list: only declared domains reachable.
- Secrets pulled from Vault per install; never logged.
- Per-run budget/time caps enforced before dispatch (max bytes, max redirects).
- Optional signed webhook handshake (HMAC over body). If enabled, builder shares secret; we provide verification helper.

Receipt entry

```
{
  "name": "external_http",
  "system": "builder_api",
  "method": "POST",
  "url": "https://api.builder.com/v1/convert",
  "status": 200,
  "duration_ms": 1800,
  "summary": "Converted document to PDF",
  "retry_count": 0
}
```

We redact query/body fields marked sensitive. If error, the receipt records status/code/message and whether we auto-refunded.

Refunds & quality

- Auto-refund on timeouts/double-fail (per error mapping).
- Manual refunds for business errors with receipt evidence.
- Quality Score includes HTTP success rate, latency, and refund %.

  7.3) Hugging Face Model — Level-1

What we’re wrapping
Any Hugging Face Inference API / Inference Endpoint model (text, vision, speech, multimodal). Builders bring the model identifier or dedicated endpoint URL plus auth; we wrap it with manifests, budgets, receipts, and monetization.

Builder flow
New Helper → Source: Hugging Face Model

Provide:

- Model ID (e.g., google/flan-t5-xl) or endpoint base URL.
- Task type (text-generation, text-classification, embeddings, translation, image-to-text, speech, custom) so we can scaffold IO schema and output mapping.
- Auth token (HF PAT or endpoint key) stored per helper/install in Vault; rotated via builder console.
- Default inference parameters (max_new_tokens, temperature, top_p, repetition_penalty, return_full_text, wait_for_model, use_cache).
- Manifest inputs/outputs (string/enum/json/file) mapped to HF `inputs` + `parameters`.
- Acceptance tests with sample prompts + expected snippets / scores.

Run dispatch

1. Run Orchestrator issues Run Token with caps: max tokens, max duration, retry budget, QPS.
2. Temporal Worker calls Hugging Face (direct or via Tool Proxy):
   - Shared API: `POST https://api-inference.huggingface.co/models/{model_id}`
   - Dedicated endpoint: builder URL (HTTPS required).
     Headers: `Authorization: Bearer <token>`, `X-Temir-Run-Id`, `X-Temir-Install-Id`, `Content-Type: application/json`.
     Body:
   ```
   {
     "inputs": "<string | array | base64>",
     "parameters": {
       "max_new_tokens": 256,
       "temperature": 0.2,
       "...": "..."
     },
     "options": { "wait_for_model": false, "use_cache": true },
     "metadata": { "run_id": "run_01HF...", "install_id": "inst_..." }
   }
   ```
3. Response normalization:
   - Text generation → `[{generated_text}]`
   - Classification → `[{label, score}]`
   - Embeddings → `{embeddings: number[][]}`
   - Vision/audio → presigned URLs or base64 we upload to S3 (if size allows).
     We coerce into manifest outputs, capture `estimated_time`, `model_sha`, `x-compute-time` headers when present.

Security & policy

- Tokens never logged; secrets materialized short-lived (platform or BYOH).
- Domains limited to Hugging Face endpoints declared in manifest.
- Per-run spend derived from builder-declared price floor + optional HF usage metrics (tokens, compute time).
- Automatic throttling when HF returns 429/503; we backoff and surface status in events.
- Data residency + PII flags respected; by default we redact `inputs` in receipts unless builder opts-in.

Receipt entry

```
{
  "name": "huggingface_model",
  "system": "huggingface",
  "model_id": "google/flan-t5-xl",
  "task": "text-generation",
  "duration_ms": 2400,
  "summary": "Generated 128 tokens",
  "usage": { "input_tokens": 256, "output_tokens": 128 }
}
```

Dedicated endpoints additionally record endpoint id/region. If HF supplies `x-request-id`, we store it for audit.

Refunds & quality

- Auto-refund on timeouts/double-fail (model loading error, capacity errors). We retry once if HF marks the error retryable.
- Manual refunds for content issues require acceptance test evidence in the receipt.
- Quality Score includes HF-specific metrics (success %, p95 latency, average tokens/run, refund rate).

8. Receipts — Contract & PDF
   JSON (JWS‑signed):
   Top‑level: schema, run_id, helper{id,version}, tenant_id, surface, timestamps, inputs (hash/URL), steps, result, costs, royalties, privacy, host{id,attestation}, signature{alg,kid,jws}.
   Signature: Ed25519 (preferred) or ES256; KMS/HSM‑backed; receipts include kid for verification.
   PDF layout (1 page, A4):
   Header: Helper, Version, Tenant, Surface, Time.
   Sections: What Happened (steps timeline), Result, Cost & Splits, Privacy, Signature (fingerprint).
   Footer: link to verify JSON + signature.
   Example (human‑readable):
   Helper: Invoice Helper (v0.7) Surface: Slack
   When: 2025‑09‑09 14:03:12 UTC Run: run_01HF...
   Inputs: invoice_pdf sha256:8f2a…, vendor_id=ACME
   Steps:

- external_flow (n8n) exec=64217 3.1s created draft bill
  Result: Draft bill D‑8821 (€1,240)
  Cost: $0.25 Split: $0.25 Helper Owner
  Privacy: file redacted
  Signature: host_eu1_2025_09 ✔

9. Royalty & Ledger — Double‑Entry Model
   Accounts: platform_revenue, publisher:<id>, coauthor:<id>, refunds, balance:tenant:<id> (legacy alias receivables:tenant via compat view).
   Per‑run booking (illustrative $0.25, consuming prepaid balance):
   Debit balance:tenant:acme +25
   Credit platform_revenue −(platform take, e.g., 20% = 5)
   Credit publisher:helper_owner −20 (or split to co‑authors per static splits)
   Refund: reverse entries linked to run_id + refund reason.
   Tables (ledger DB):
   ledger_accounts(account_id, type)
   ledger_entries(entry_id, run_id, account_id, minor, currency, ts, direction, idempotency_key)
   payouts(payout_id, account_id, amount_minor, ts, stripe_transfer_id)
   Invariants: sum of paired entries per run = 0; amounts in minor units (cents); append‑only; partition by month.

10. Trust & Safety (how we make this reliable)
    Before listing (quality gates)
    Static checks: manifest validity, security scans, domain allow‑lists.

Acceptance tests (required): 2–5 cases provided by builder.

Golden checks: tiny platform dataset for common categories.

Canary: first 100 runs rate‑limited with “beta” badge.

Verified Publisher (optional): identity + deeper review.

During runs (guardrails)
Per‑run caps: max budget (e.g., $0.50), max duration (e.g., 60s), max tokens.

Dry‑run mode: previews for risky actions (human confirm).

Network allow‑list via Tool Proxies: only permitted services reachable.

Org policies: enforce residency, schedules, ban certain actions.

Throughput ramp: new helpers can’t spike spend.

After runs (evidence & enforcement)
Signed receipt each run (tamper‑evident).

One‑click refund/credit if outcome is invalid.

Quality Score on the card: 7‑day success rate, p95 latency, avg cost/success, refund rate, badges.

Auto‑quarantine/de‑list on poor metrics.

11. Technical Architecture (systems view)
    [ Marketplace + Public APIs ]
    │
    ▼
    [ API Gateway ] (JWT verify, rate limit, mTLS)
    │
    ▼
    ┌──────────────────────────────────────────────────────────────────┐
    │ CONTROL PLANE │
    │ Identity & RBAC • Catalog • Install • Policy • Ledger/Payouts │
    │ Receipt Service • Host Registry • Artifact Registry • Search │
    │ (Postgres + Redis + Typesense + Vault + Stripe + S3) │
    └─────────▲───────────▲───────────▲──────────▲──────────▲──────────┘
    │ │ │ │ │
    │ [ Temporal ] │ │ │
    │ (workflows) │ │ │
    │ │ │ │ │
    ┌────┴────┐ │ ┌─────┴────┐ │ ┌────┴────┐
    │ Proxies │◄─────┘ │ Platform │ │ │ BYO/PMH │
    │ Slack/ │ mTLS+Token │ Host │ │ │ Host │
    │ Xero/… │ │ (K8s) │ │ │ Agent │
    └─────────┘ └──────────┘ │ └──────────┘
    ▲ ▲
    └──────────── Receipts (signed) ───────┘

Key ideas
Control Plane is the brain (who can run what, where, and for how much).

Hosts do the compute (our K8s, their host agent).

Tool Proxies are the only allowed egress; they enforce policy and meter usage.

Receipts are signed at the host and stored by the Receipt Service.

Ledger books money with double‑entry accounting; Stripe Connect pays builders.

12. Tech Stack (final choices)
    Layer
    Primary
    Why
    Frontend
    Next.js (React, TS)
    SSR, fast dev, SEO for marketplace
    Design
    Radix UI + Tailwind
    Accessible, quick theming, build the signed-in app (marketplace, console, settings) with Radix UI + Tailwind (optionally via shadcn/ui) for accessible, consistent, maintainable UI.
    Design (public marketing site)
    React Bits
    Flashy/animated sections for homepage/marketing. Guardrail: decoration only (heroes, reveals, loaders). Core controls (forms, dialogs, menus) stay on Radix.
    Gateway
    Envoy/Kong
    mTLS, rate limits, JWT verify
    App Backends
    NestJS (TypeScript)
    Clear architecture, DI, decorators
    Workflows
    Temporal (TypeScript SDK)
    Durable runs, retries, timers
    Control DB
    PostgreSQL (DB: app_control)
    ACID, RLS, JSONB
    Ledger DB
    PostgreSQL (DB: app_ledger)
    Separate DB in same cluster (MVP); double‑entry
    Search
    Typesense
    Simple, fast catalog search
    Cache
    Redis
    Sessions, rate limits, hot reads
    Blobs
    S3‑compatible
    Receipts JSON/PDF, uploads
    Artifacts
    OCI Registry
    Helper/part images, cosign signed
    Secrets
    Vault + Cloud KMS/HSM
    Per‑install tokens; host keys
    Runtime
    Kubernetes + containerd with gVisor/Kata
    Multi‑tenant isolation
    BYOH Agent
    Go
    Lightweight, static binary
    Payments
    Stripe + Stripe Connect
    Multi‑party payouts
    Observability
    OpenTelemetry → Prometheus/Loki/Tempo
    Metrics/logs/traces

DB decision (MVP): 1 Postgres cluster, 2 databases (app_control, app_ledger). Clear split path to 2 clusters on different servers when we hit thresholds (see §16).

13. Data Stores & Responsibilities
    Postgres (Control): tenants, users, helpers/parts/versions, manifests (JSONB), installs, run metadata (small), policies, hosts, receipt indexes (pointers to S3).

Postgres (Ledger): double‑entry ledger_entries, ledger_accounts, payouts, refunds. Append‑only, SERIALIZABLE, partitioned by month, amounts in minor units (cents).

Temporal DB (Postgres schema): workflow state (owned by Temporal).

Typesense: marketplace search, receipt metadata tags (no PII).

Redis: sessions, Run Token cache, rate limits, webhook buffers.

S3: receipts JSON (signed JWS) + PDF, uploaded files, SBOMs, exports.

OCI Registry: helper/part images (signed with cosign).

Vault/KMS: secrets and signing keys; KMS signs receipts (Ed25519 preferred).

Telemetry: Prometheus (metrics), Loki (logs), Tempo/Jaeger (traces).

14. Contracts & Schemas
    14.1 Manifest (YAML)
    name: invoice-helper
    version: 0.7.0
    description: Create draft bills from supplier PDFs.
    inputs:

- name: invoice_pdf
  type: file
  accept: [application/pdf]
- name: vendor_id
  type: string
  outputs:
- name: draft_bill_id
  type: string
  permissions:
  slack: { scopes: ["channels:history", "chat:write"] }
  network: { allow_domains: ["api.xero.com", "files.slack.com"] }
  pricing: { model: per_run, amount_usd: 0.25 }
  resale: { allowed: true, min_price_usd: 0.25 }
  dependencies:
- { part: pdf-reader, version: "^1.4", split_pct: 16 }
- { part: xero-connector, version: "^2.1", split_pct: 12 }
  receipt: { redact: ["inputs.invoice_pdf"] }
  host_requirements: { level: "L1" } # L1 signed receipts; L2 attestation optional

  14.2 Receipt (JSON + JWS)
  {
  "schema": "temir.receipt.v1",
  "run_id": "run_01HF...",
  "helper": {"id": "invoice-helper", "version": "0.7.0"},
  "tenant_id": "acme-co",
  "surface": "slack",
  "timestamps": {"start": "2025-09-09T14:03:12Z", "end": "2025-09-09T14:03:15Z"},
  "inputs": {"invoice_pdf": {"hash": "sha256:8f2a..."}, "vendor_id": "ACME"},
  "steps": [
  {"name": "pdf-reader", "version": "1.4", "duration_ms": 2300, "summary": "parsed totals"},
  {"name": "xero-connector", "version": "2.1", "duration_ms": 700, "summary": "created DRAFT bill #D-8821"}
  ],
  "result": {"status": "ok", "draft_bill_id": "D-8821", "currency": "EUR", "amount": 1240.0},
  "costs": {"run_minor": 25, "currency": "USD", "model_tokens": 32100, "tool_minor": 5},
  "royalties": [
  {"publisher": "alice", "artifact": "invoice-helper@0.7.0", "minor": 18, "currency": "USD"},
  {"publisher": "bob", "artifact": "pdf-reader@1.4", "minor": 4, "currency": "USD"},
  {"publisher": "carol", "artifact": "xero-connector@2.1", "minor": 3, "currency": "USD"}
  ],
  "privacy": {"redacted_fields": ["inputs.invoice_pdf"]},
  "host": {"id": "host_eu1", "runtime": "v0.6.2", "attestation": null},
  "signature": {"alg": "EdDSA", "kid": "host_eu1_2025_09", "jws": "eyJhbGciOiJFZERTQSJ9..."}
  }

  14.3 Run Token (claims)
  {
  "iss": "temir.control-plane",
  "sub": "run_01HF...",
  "aud": ["hosts","proxies"],
  "helper_id": "invoice-helper",
  "version": "0.7.0",
  "install_id": "inst_01H...",
  "tenant_id": "acme-co",
  "surface": "slack",
  "allow_connectors": ["slack","xero","notion"],
  "allow_domains": ["api.xero.com","files.slack.com"],
  "data_classes": ["financial","pii_read"],
  "max_budget_minor": 50,
  "currency": "USD",
  "max_duration_ms": 60000,
  "max_model_tokens": 100000,
  "rate_limit_strategy": "reject",
  "sandbox": false,
  "user_context": { "id": "slack:T12345:U67890", "role": "member", "locale": "en-US" },
  "iat": 1757422992,
  "exp": 1757423052,
  "jti": "uuid"
  }

15. Key Services (what each does)
    Identity & RBAC: Tenants, publishers, users, roles; OIDC/SAML SSO.

Catalog: Helpers/parts/versions/manifests; search indexing; dependency graph.

Install Service: Where a helper is installed (Slack workspace, hosted app, embed, API). Owns install config, and manages connector prerequisites via OAuth2 connect sessions + per‑actor Connector Grants (tokens stored in Vault/secret store).

Policy Service: Org rules (allow‑lists, residency, schedules, human‑in‑loop). Evaluated before issuing Run Tokens.

Run Orchestrator (Temporal): Creates run, mints Run Token, dispatches to a host, tracks retries/timeouts.

Receipt Service: Validates host signature, stores receipt JSON to S3, renders PDF, exposes viewer/export.

Ledger & Payouts: Double‑entry accounting; applies splits; integrates with Stripe Connect; refunds.

Host Registry: Registers hosts, health, region tags, public keys, attestation level.

Artifact Registry: Stores signed helper/part images; verifies SBOM and signatures at publish.

Tool Proxies: Gateways to Slack/Notion/Xero/etc.; verify Run Tokens; enforce policy; record step summaries.

Picker Registry: Versioned catalog of dynamic input pickers (GA4 properties, metrics, etc.) used by Console/Hosted wizards and Slack modals. Tiered openness: platform-owned defaults, tenant private declarative compositions, and reviewed community inclusion (no arbitrary runtime code).

16. Execution Flow (step‑by‑step)
    Slack run
    User runs `/temir` → picks a helper → enters small inputs → run starts.
    If the helper requires file upload or a complex wizard, Temir routes to the Console (“continue in browser”).

Slack event → Gateway → Control Plane checks install & policy.

Run Orchestrator creates run + Run Token.

A Host executes the helper (container/WASI), with default‑deny egress; only Tool Proxies reachable.

Helper calls Tool Proxies (Slack/Xero); proxies verify token/policy and emit minimal telemetry.

Host produces Receipt JSON, signs it (KMS/HSM), uploads to S3; Receipt Service renders PDF.

Temir posts result + Console links (run + receipt) back to Slack.

Ledger books charge + royalty splits; payouts scheduled.

Hosted app / Embed / API
Same steps; only the entry surface differs (web form, iframe, or REST POST /runs).

17. Monetization
    Pricing models: per‑run; subscription (credit buckets); hybrid (base + overage).

Royalty splits: fixed percentages declared at publish time; must sum to 100% across helper + parts.

Payouts: Stripe Connect; periodic; statements show runs, platform take, splits, refunds.

OEM/Resale: Builders can allow resale (min price floor). White‑label app and embed support this.

Example split (illustrative): A $0.25 run → $0.18 helper author, $0.04 PDF reader, $0.03 connector; platform applies take (e.g., included in pricing).

White‑label hosted apps: No separate “hosting fee” by default; hosted apps are billed per run using the same pricing engine (free/trial/paid modes with builder and platform floors), plus an application‑fee commission on end‑consumer payments. Frontend hosting (domains, TLS, static assets) is treated as platform overhead unless we introduce higher‑tier plans later.

Hosting (future phase): For platform‑hosted helpers, builders will buy hosting credits (a credit_bucket product) that are debited by the platform’s actual infra cost per run (platform_cost_minor). End‑user helper pricing and revenue splits stay separate from hosting credits; receipts and ledgers expose list price, charged price, and platform cost for transparent “you charged X, hosting cost Y, net Z” accounting.
Current implementation: runs now record `platform_cost_minor` and post hosting debits (`hosting:tenant:<builder>` → `platform_cost_recovery`) alongside normal revenue splits; hosting credits are a dedicated balance distinct from buyer credits and builder earnings.

18. Security & Compliance
    Isolation: gVisor/Kata; network default‑deny; only proxies reachable.

Secrets: per‑install secrets and per‑actor OAuth2 Connector Grants (refresh tokens) stored in Vault/secret manager; never stored in receipts.

Redaction: sensitive fields omitted from receipts; hashes stored for integrity.

Supply chain: SBOM (Syft), scanning (Trivy), signing (cosign), provenance CI.

Key mgmt: Ed25519 (or ES256) signing keys in KMS/HSM; rotate; receipts include kid.

Backups: PITR for Postgres; S3 versioning; restore drills.

Residency: tenant‑level data placement (EU/US) for hosts and storage.

Compliance path: SOC 2 controls; DPA; retention: raw inputs 30–90 days, receipts 1–3 years.

19. Database Deployment Strategy
    MVP: One Postgres cluster, two databases → app_control (catalog) and app_ledger (money).

Separate connection pools & roles:

app_pool → app_control (READ COMMITTED, 3s timeout)

billing_pool → app_ledger (SERIALIZABLE, 5s timeout, synchronous_commit=on)

Ledger is append‑only, minor units, partitioned monthly, idempotency keys on inserts.

Keep all blobs (receipts) in S3.

Split trigger (move ledger to its own server/managed DB):

300 runs/sec or > 1–2k ledger rows/sec sustained; or

1% SERIALIZABLE retry rate; or

Migrations/ops for one DB impacting the other.

Split plan: Stand up new ledger cluster → logical replication from old → flip billing writes → retire old after safety window.

20. SLOs, Metrics, and Alerts
    SLOs: p95 end‑to‑end run latency < 5s (short jobs); 100% receipt issuance; 99.9% run completion excluding third‑party outages.

Metrics: runs/min, queue depth, host cold‑starts, proxy latency, error rate by helper/version, payout lag, refund rate.

Alerts: failed receipt signing, ledger booking lag, abnormal refund spikes, budget overrun attempts, host heartbeat loss.

21. Ranking & Reputation (how the store stays useful)
    Quality Score (visible on cards): last 7‑day success rate, p95 speed, avg cost per successful run, refund rate.

Badges: Verified Publisher, Host Level (L1/L2/L3), Data Residency.

Sorting: quality‑first; can filter by badges and residency.

Auto moderation: spike in errors/refunds → throttle or de‑list until resolved.

22. Builder Console (exact tabs)
    Overview: name, description, logo, price, surfaces (Slack/Notion/Web/API).

Inputs/Outputs: define schema; used to auto‑generate forms & API.

Permissions: Slack/Notion scopes; connectors; allowed domains.

Dependencies: choose parts; set split percentages.

Hosting: Platform‑Hosted (default), BYOH registration wizard.

Tests: upload acceptance tests; run locally and in sandbox.

Publish: versioning, canary rollout, submit for Verification.

Usage & Payouts: runs, revenue, split payouts, speed, error rates; export receipts CSV.

Advanced (optional): logs, traces, performance heatmaps.

23. Pre‑Listing & Run‑Time Validation (summary)
    Pre‑listing: static checks → acceptance tests → golden checks → canary.

Run‑time: per‑run budget/time/token caps; dry‑run previews; proxies; org policies; throughput ramp.

Post‑run: signed receipts; refunds; Quality Score; quarantine if needed.

24. APIs (external)
    POST /v1/runs — start a run (embed/API).

GET /v1/runs/{id} — get outputs + receipt JSON/PDF link.

POST /v1/installs/slack/oauth/callback — complete Slack install.

POST /v1/refunds — request refund with reason + run_id.

GET /v1/receipts?filters… — list/export receipts.

GET /v1/catalog/helpers — browse marketplace (public).

(Full OpenAPI to be published; embed script loads a small bootloader that renders the helper form from manifest.)

25. Roadmap (12 months)
    Months 0–2 (MVP — Core Surfaces)

Public Marketplace: browse helpers with price, permissions, and a sample receipt

Console Runner: run helpers directly in the web Console; inspect outputs, events, and receipts

Slack app: one-click install; run helpers in channels; “View Receipt” link in replies

API (basic): simple HTTP endpoint to start runs and fetch results/receipts

Signed Receipts v1: cryptographically signed JSON + downloadable PDF for every run

Ledger (fixed splits): automatic revenue split to helper owner (and optional co-authors)

n8n Level-1: call an external n8n workflow via secure webhook (no plugin)

Refunds: auto on timeouts/technical failures; manual flow for bad outputs

Quality Score: rank helpers by success rate, speed, cost per success, and refund rate

Months 3–5 (Phase 2 — Policy & Integrations)

Admin Policy UI: budgets, allowed external services, working hours, human-approval toggles

Bulk Exports: receipts/runs to CSV or object storage by date range

More Connectors: Notion, Gmail, HubSpot via policy-enforced proxies

Builder Analytics: runs, success rate, 95th-percentile speed, cost per successful run

External HTTP Level-1: builder UX + host runtime so custom HTTPS APIs can ship as helpers (Console first, then Slack/Hosted once guardrails verified)

Months 6–8 (Phase 2 — Hosted / Embed / Advanced Hosts)

Hosted Apps (Phase 2): one-click white-label web forms at platform subdomains and custom domains, backed by installs and hosted_apps metadata

Embed widget (Phase 2): script to embed the helper form; theming controls, localization, and friendly error states

Bring-Your-Own Host (creator-run) & Partner-Operated Hosts: run helpers on creator/partner infrastructure with the same receipts and billing

Host Trust Levels (L1/L2): baseline signed receipts; optional hardware attestation badge

Verified Publisher: identity check + manual review badge

Simple Composition UI (optional): chain a few parts/helpers into a new helper (not a full workflow editor)

Hugging Face Level-1: direct model integration (task presets, rate limits, usage-based receipts) after External HTTP proves the pathway

Months 9–12

Enterprise Private Catalogs: org-only store with single sign-on and role-based access control

Data Residency Controls: choose where data and execution live (e.g., EU or US)

Advanced Revenue Splits: add caps and weighted rules for fairer payouts

Service Level Agreement (SLA): published uptime/response targets with credits for breaches

SOC 2 Type I Audit: independent report validating security and process controls

26. Team & Responsibilities (lean start)
    Platform Backend (CP): Identity/RBAC, Catalog, Install, Policy.

Runtime/Hosts: K8s executors, host agent, isolation, scaling.

Integrations: Slack/Notion + first 3–5 business systems.

Receipts & Ledger: signing, storage, PDF, double‑entry, payouts.

Web & Console: Marketplace, Hosted/Embed, Builder Console.

DevEx: SDKs (TS/Python), CLI, local runner, acceptance test harness.

Security/Infra: Vault/KMS, CI supply chain, observability, SRE.

Design/PM: UX flows, copy, ranking, verification program.

27. Legal & Policy
    Terms for builders: allowed content, licensing, resale flag & price floor, responsibility for acceptance tests.

Buyer agreement: usage, budgets, refund conditions, data handling, retention.

Privacy & DPA: processing purpose (runs & receipts), retention windows, residency options.

Abuse & takedown: spam, unsafe actions, IP violations; penalties and delisting steps.

28. FAQs (buyer & builder)
    Q: Do I have to trust a black box?
    A: No. Every run has a signed, human‑readable receipt you can download and audit.

Q: Will it eat our credits?
A: Per‑run budgets, daily caps, trial credits, pre‑flight estimates, and refund/quarantine protect you.

Q: Can I use it outside Slack?
A: Yes—white‑label app, embed widget, or API, with the same receipts and billing.

Q: How do creators get paid?
A: Automatic per‑run royalties to helper authors and part authors; Stripe Connect payouts.

Q: Can creators host on their own servers?
A: Yes (BYOH). Runs still carry Run Tokens, go through Tool Proxies, and produce signed receipts.

29. Open Questions (track as decisions)
    Attestation scope for L2 (which TEEs supported first?).

Default trial credit amount and price floor policy.

Refund SLA and evidence requirements per category.

Which 3–5 connectors ship in MVP (Slack, Notion, Xero, Gmail, HubSpot?).

First golden datasets (e.g., invoices, support emails) and acceptance criteria.

Final Takeaway
You now have the full picture—product vision, UX, hosting modes, guardrails, receipts & royalties, architecture, stack, data contracts, databases, security, SLOs, roadmap, and team plan. This is ready to turn into epics/tickets.
If you want, I can convert this into:
a PRD (Product Requirements Doc) with acceptance criteria, or

a system design deck (10–15 slides) for internal review, or

a Helm/K8s bill of materials for the first deployment.
