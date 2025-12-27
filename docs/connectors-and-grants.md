Status: Active  
Owner: Platform / Security  
Last Updated: December 2025

# Connectors & Per‑User OAuth Grants

This document defines how Temir integrates with third‑party systems (Google, Notion, Xero, etc.) using **per‑user OAuth2**, while keeping the platform’s core invariants intact:

- **Runs stay atomic** (clear inputs → side effects → receipt), even when UX is multi‑step.
- **Secrets never leak** into manifests, receipts, logs, or client code.
- **Tool Proxies remain the only egress** and enforce Run Token policy.
- **The same connector model works across Console, Slack, Hosted, and Embed**.

This is a **platform contract** and should be treated as design‑level source of truth.

---

## 1) Problem Statement

Some helpers require interactive setup before a run can execute:

- OAuth2 consent + token storage (per end user)
- Listing/selecting remote resources (e.g., GA4 properties)
- Dependent option selection (property → metrics/dimensions)

We must support these workflows without:

- Turning the platform into a generic workflow/chat editor
- Holding long‑running “interactive runs” open
- Allowing helpers to carry raw OAuth secrets

---

## 2) Core Concepts

### 2.1 Actor (cross‑surface user identity)

An **Actor** is the stable identity we key per‑user grants to.

We represent it as a single string `actor_id`, namespaced by surface:

| Surface      | Example `actor_id`            | Source of truth             |
| ------------ | ----------------------------- | --------------------------- |
| Console      | `clerk:user_2abc...`          | Clerk user id               |
| Slack        | `slack:T12345:U67890`         | Slack `team_id` + `user_id` |
| Hosted/Embed | `end_user:google:10987654321` | Google `sub` from OAuth2    |

**Rules**

- `actor_id` is **not** an auth mechanism. It is a lookup key used _after_ the surface has authenticated the request.
- `actor_id` must be stable and portable across services. Treat it as an immutable identifier.
- Store it in `metadata.user.id` when creating runs so it flows into `RunTokenClaims.user_context.id` for Tool Proxy resolution.

### 2.2 Connector

A **Connector** is a platform‑supported integration surface (e.g., `ga4`, `notion`, `xero`).

Each connector defines:

- OAuth2 configuration (auth URL, token URL, scopes)
- Discovery APIs (list resources, validate selections)
- A **Picker Registry surface** for dynamic inputs (properties, metrics, dimensions) with strict SLOs and caching
- Tool Proxy methods (the only allowed egress to the provider)
- Receipt semantics (what we record, what we redact)

### 2.3 Connector Grant (per‑user OAuth2)

A **Connector Grant** is an OAuth2 authorization (refresh token + scopes) owned by a single actor, stored server‑side.

It is scoped by:

- `tenant_id` (the tenant that owns the install/run economics)
- `connector` (e.g., `ga4`)
- `actor_id` (who authorized the connector)

It is **not** embedded in an install. Installs declare _required connectors_; grants satisfy them at runtime per actor.

---

## 3) Data Model (Control Plane)

### 3.1 `connector_grants` (app_control)

One row per per‑actor authorization (optionally allow multiple grants per actor via `provider_subject` + `label`).

Recommended shape (conceptual):

```sql
CREATE TABLE app_control.connector_grants (
  connector_grant_id TEXT PRIMARY KEY,            -- cg_*
  tenant_id          TEXT NOT NULL,
  connector          TEXT NOT NULL,               -- 'ga4', 'notion', 'xero', ...
  actor_id           TEXT NOT NULL,               -- see §2.1

  provider           TEXT NOT NULL,               -- 'google'
  provider_subject   TEXT NOT NULL,               -- OAuth2 subject (e.g., Google 'sub')
  scopes             TEXT[] NOT NULL,
  status             TEXT NOT NULL,               -- active|revoked|expired|error

  token_ref          TEXT NOT NULL,               -- pointer into Vault/secret store
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at       TIMESTAMPTZ NULL,
  revoked_at         TIMESTAMPTZ NULL,

  label              TEXT NULL,                   -- optional: "Work account", "Personal"
  metadata           JSONB NULL                   -- minimal, non-sensitive (no tokens)
);

-- For “one grant per actor per connector”:
CREATE UNIQUE INDEX ON app_control.connector_grants (tenant_id, connector, actor_id);

-- For “multiple accounts per actor”:
-- CREATE UNIQUE INDEX ON app_control.connector_grants (tenant_id, connector, actor_id, provider_subject);
```

**Token storage rule:** `token_ref` points to a secret store entry containing refresh token + access token cache + expiry timestamps. Tokens are never stored in Postgres.

### 3.2 Hosted sessions (Hosted/Embed only)

Hosted surfaces need a session concept because end users are not Clerk users.

Recommended approach:

- `temir_hosted_session` cookie (HTTP‑only, SameSite=Lax, Secure in prod)
- Server stores a session record keyed by random id
- After OAuth2 completes, the hosted session is bound to `actor_id = end_user:google:<sub>`

This enables:

- secure connector grant lookup
- CSRF defense for “connect” and “run” actions
- rate limiting and abuse controls per visitor

---

## 4) OAuth2 Implementation Requirements

### 4.1 Platform‑owned OAuth app credentials

Temir owns the OAuth app credentials (client id/secret and redirect URIs) for platform connectors.

This is required to support:

- consistent UX across surfaces
- centralized security posture (secret handling, logging, rotation)
- shared quota management and provider verification

**Optional (future):** BYO OAuth app credentials per builder/tenant is possible, but is deliberately deferred due to operational complexity (verification, redirect URI management, quotas, support).

### 4.2 PKCE + signed state

Best‑practice requirements:

- Use **PKCE** even for server‑side flows (defense in depth; protects against code interception).
- Use a **signed and expiring `state`** that encodes:
  - `tenant_id`
  - `connector`
  - `surface` (console|slack|hosted|embed)
  - `actor_id` when known (console/slack); hosted binds post‑callback
  - `return_to` (validated against allow‑list)
  - nonce + expiry
- Never trust raw `return_to` without strict validation (prevent open redirects).

### 4.3 Scope escalation

If a helper requires scopes not present in the current grant:

- UI must prompt for re-consent with expanded scopes.
- Grant is updated (new token_ref) and a `connector_grant_updated` event is recorded.

---

## 5) Runtime Resolution (Tool Proxy)

Tool Proxies must resolve the correct grant deterministically:

Inputs available at runtime:

- Run Token claims: `tenant_id`, `install_id`, `allow_connectors`, `user_context.id` (actor_id), budgets
- Connector being invoked (e.g., `ga4`)

Resolution algorithm:

1. Verify Run Token signature + claims (aud/iss/sub/exp/allowlists).
2. Ensure connector is allowed (`allow_connectors` contains connector).
3. Resolve `connector_grant` by `(tenant_id, connector, actor_id)`.
4. If missing → return a typed error `connector_grant_required` (non‑retryable).
5. Use secret store via `token_ref` to refresh token if needed.

This keeps:

- helpers free of OAuth secrets
- egress centrally controlled and auditable

## 5.1 Pickers (pre-run discovery) and grants

Pickers execute in the **pre-run UX path** (Console/Slack/Hosted) to resolve dynamic inputs. They use the same Actor + Connector Grant model but do not rely on Run Tokens (no run exists yet).

To scale this safely, pickers should be managed via the **Picker Registry** (Tier 1 platform pickers, Tier 2 tenant declarative compositions, Tier 3 reviewed community contributions).

See `docs/picker-registry.md`.

---

## 6) Receipts, Privacy, and Auditability

### 6.1 What receipts should show

Receipts should capture:

- which connector was used (e.g., `ga4`)
- what operation happened (e.g., `run_report`)
- which resources were accessed (property id, date range) **only if non‑PII**
- cost summary and step timings

### 6.2 What receipts must never include

- access tokens, refresh tokens, auth codes
- raw PII from provider identities (email, full name) unless explicitly required by policy and redacted by default

### 6.3 Recommended receipt evolution

To support enterprise audits, we will eventually include an **actor block** in receipts (e.g., `actor: { id, surface }`) with strict redaction rules for Hosted/Embed end users.

Until then:

- store actor identity in run metadata and internal logs
- expose only to tenant admins according to policy

---

## 7) Operational Guardrails

- **Rate limits** per `(tenant_id, actor_id, connector)` for discovery endpoints and tool proxy calls.
- **Caching** for discovery lists (properties, metadata) with short TTL to keep Slack modal option loading fast.
- **Revocation** endpoint per grant; propagate to token cache and invalidate sessions.
- **Background health** job: detect revoked/expired refresh tokens and mark grants `expired|error`.

---

## 8) Implementation Notes (alignment with current codebase)

- Runs already carry `metadata.user.id` and Run Tokens already embed `user_context.id` (`apps/api/src/modules/runs/run-token.service.ts`).
- Tool Proxies already exist as a pattern (Slack Proxy, HTTP Proxy). New connectors follow the same pattern: verify Run Token → enforce policy → call provider.
- Slack supports interactive modals and button URLs (`docs/slack-integration.md`). Hosted surfaces require a dedicated hosted session + public run endpoint (see `docs/web-architecture.md` and Hosted routes in `apps/web`).
