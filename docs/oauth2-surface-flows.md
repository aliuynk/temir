Status: Active  
Owner: Platform / Identity  
Last Updated: December 2025

# OAuth2 Across Console / Slack / Hosted

This document specifies the **concrete OAuth2 mechanics** for per-user connector grants across all surfaces, including how we mint connect URLs, validate callbacks, bind sessions, and resume the user’s flow.

It builds on:

- `docs/connectors-and-grants.md` (entities + storage + Tool Proxy resolution)
- `docs/interactive-wizards.md` (multi-step UX without interactive runs)

---

## 1) Platform Endpoints (recommended)

We standardize connector OAuth on a small set of endpoints per connector:

### 1.1 Connect session (mint a safe browser URL)

Create an expiring “connect session” that encodes the request context and becomes the OAuth `state`.

```
POST /v1/connectors/:connector/connect-sessions
```

Response:

```json
{
  "connectSessionId": "cs_...",
  "authorizeUrl": "https://api.agentcommons.io/v1/connectors/ga4/oauth/authorize?cs=cs_..."
}
```

**Why this exists**

- No surface needs to build a fragile `state` payload client-side.
- Slack can safely render a single URL in a button.
- Hosted can safely redirect without needing an authenticated identity yet.

### 1.2 Authorize (redirect to provider)

```
GET /v1/connectors/:connector/oauth/authorize?cs=cs_...
```

Server responsibilities:

- load connect session
- compute PKCE challenge
- redirect to provider auth URL with `state = signed(cs_payload)` and `code_challenge`

### 1.3 Callback (provider → platform)

```
GET /v1/connectors/:connector/oauth/callback?code=...&state=...
```

Server responsibilities:

- validate `state` signature + expiry
- exchange code for tokens (PKCE verifier)
- upsert `connector_grants` (tokens stored in secret manager)
- execute surface-specific post‑connect behavior
- redirect to `return_to` (or show a “Connected, you can close this tab” page)

### 1.4 Revoke (user disconnects)

```
POST /v1/connectors/:connector/grants/:connectorGrantId/revoke
```

- revoke in provider (best effort)
- mark grant revoked
- invalidate token caches

---

## 2) Connect Session Payload (state contents)

The connect session payload is the minimum context required to complete OAuth safely:

```ts
type ConnectSession = {
  connectSessionId: string;      // cs_*
  tenantId: string;
  connector: string;             // 'ga4'
  surface: 'console' | 'slack' | 'hosted' | 'embed';

  // When known (console/slack):
  actorId?: string;

  // When hosted/embed:
  hostedSessionId?: string;      // browser cookie-bound session id
  hostedSubdomain?: string;      // optional: for return routing

  // Optional resumption info:
  returnTo?: string;             // validated allow-list
  slack?: {
    teamId: string;
    channelId?: string;
    userId: string;
    responseUrl?: string;
    triggerId?: string;
  };

  issuedAt: string;              // ISO
  expiresAt: string;             // ISO (short TTL: ~10 minutes)
  nonce: string;
};
```

**Security requirements**

- Store connect session server-side (Redis recommended) and sign `state`.
- Validate `returnTo` against a strict allow-list:
  - Console origin(s)
  - Hosted subdomain origin(s)
  - A small set of known “connect complete” pages
- Never accept arbitrary redirect targets.

---

## 3) Console Flow

### 3.1 Preconditions

- User is authenticated (Clerk).
- Tenant context known.
- Actor id is `clerk:<userId>`.

### 3.2 Flow

1) Console calls:
   - `POST /v1/connectors/ga4/connect-sessions` (Clerk auth, tenant guard)
2) Console redirects the browser to `authorizeUrl`
3) Callback stores grant and redirects back to Console wizard.

### 3.3 Scope escalation

If a helper requires additional scopes, the Console creates a new connect session with expanded scopes and repeats the flow.

---

## 4) Slack Flow

Slack users are not necessarily Clerk users, so Slack uses **Slack request authentication** + `actor_id = slack:<teamId>:<userId>`.

### 4.1 Flow (connect)

1) User triggers `/ga4` (or button).
2) API checks if grant exists for `(tenantId, actorId, connector)`.
3) If missing → respond with an ephemeral message containing a button:
   - `Connect GA4` → points to `authorizeUrl` for a newly created connect session.
4) User completes Google consent in browser.
5) Callback stores the grant and then:
   - posts a DM / ephemeral “Connected” message
   - optionally opens the modal wizard via `trigger_id` (if still valid) or instructs user to re-run the command.

**Operational note:** Slack `trigger_id` expires quickly. Treat “auto-open modal after connect” as best-effort; always support “re-run /ga4”.

### 4.2 Flow (wizard)

Slack modal inputs should use:

- `external_select` for properties
- `multi_external_select` for metrics/dimensions

Option providers must respond quickly and use caching.

---

## 5) Hosted / Embed Flow

Hosted/Embed users are not Clerk users and may not have any identity before OAuth.

### 5.1 Hosted session

- Create `hosted_session_id` cookie on first page load.
- Use it to rate limit and to bind the eventual `actor_id` after OAuth.

### 5.2 Flow

1) User opens hosted app `/{subdomain}`.
2) UI calls `GET /v1/hosted-apps/:subdomain` (public) to get manifest.
3) UI checks if grant exists for `(tenantId, hostedSessionId, connector)`:
   - If grant missing → show “Connect GA4”.
4) Clicking “Connect GA4” creates a connect session bound to `hostedSessionId` and redirects to provider.
5) Callback stores grant under `actor_id = end_user:google:<sub>` and binds it to hosted session.
6) Redirect back to hosted wizard; UI now uses `actor_id` implicitly via hosted session.

---

## 6) Discovery Endpoints Auth (dynamic options)

Discovery endpoints must be callable from all surfaces:

- Console: Clerk auth
- Slack: Slack signature auth
- Hosted/Embed: hosted session auth

In all cases, the server resolves:

`tenant_id + actor_id` → connector grant → provider API call

and returns sanitized option lists (no PII by default).

### Picker Registry note

Discovery endpoints for dynamic input options should be implemented as **pickers** and managed via the Picker Registry (see `docs/picker-registry.md`). This is required to meet Slack latency expectations, enforce caching/rate limits, and keep the ecosystem open without allowing arbitrary runtime code.

---

## 7) Failure Modes (standard)

- `connector_grant_required` → surface shows “Connect” CTA
- `connector_scope_insufficient` → surface shows “Reconnect (approve permissions)”
- `connector_grant_revoked` / `connector_grant_expired` → surface shows “Reconnect”

All are non-retryable at the run level; retries happen via user action.
