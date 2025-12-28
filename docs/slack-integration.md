# Slack Integration

Status: Active  
Owner: Platform

This document describes the Slack surface integration for Temir, enabling users to run helpers directly from Slack workspaces.

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────────┐
│                         Slack Platform                            │
│  ┌─────────────┐  ┌─────────────┐  ┌──────────────┐              │
│  │ Slash Cmds  │  │ Events API  │  │ Interactions │              │
│  └──────┬──────┘  └──────┬──────┘  └──────┬───────┘              │
└─────────┼────────────────┼────────────────┼──────────────────────┘
          │                │                │
          ▼                ▼                ▼
┌──────────────────────────────────────────────────────────────────┐
│                       Temir API                           │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │                    SlackEventsController                    │  │
│  │  • POST /v1/slack/commands                                  │  │
│  │  • POST /v1/slack/events                                    │  │
│  │  • POST /v1/slack/interactions                              │  │
│  └───────────────────────────┬────────────────────────────────┘  │
│                              │                                    │
│  ┌───────────────────────────▼────────────────────────────────┐  │
│  │                      SlackService                           │  │
│  │  • OAuth flow handling                                      │  │
│  │  • Signature verification                                   │  │
│  │  • Run triggering & result posting                          │  │
│  └───────────────────────────┬────────────────────────────────┘  │
│                              │                                    │
│  ┌───────────────────────────▼────────────────────────────────┐  │
│  │                      RunsService                            │  │
│  │  • Temporal workflow dispatch                               │  │
│  │  • Run lifecycle management                                 │  │
│  └────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

## Data Model

### slack_installations

Stores Slack workspace installations. One row per team-tenant pair.

| Column                | Type    | Description           |
| --------------------- | ------- | --------------------- |
| slack_installation_id | TEXT PK | Internal ID           |
| team_id               | TEXT    | Slack workspace ID    |
| team_name             | TEXT    | Workspace name        |
| bot_user_id           | TEXT    | Bot user ID           |
| bot_access_token      | TEXT    | Bot OAuth token       |
| installed_by_user_id  | TEXT    | Installing Slack user |
| app_id                | TEXT    | Slack app ID          |
| scopes                | TEXT[]  | Granted OAuth scopes  |
| tenant_id             | TEXT FK | Linked Temir tenant   |
| is_active             | BOOLEAN | Installation status   |

### slack_helper_installs

Links helpers to Slack installations with optional slash commands.

| Column                  | Type    | Description                      |
| ----------------------- | ------- | -------------------------------- |
| slack_helper_install_id | TEXT PK | Internal ID                      |
| slack_installation_id   | TEXT FK | Parent installation              |
| install_id              | TEXT FK | Base install record              |
| helper_id               | TEXT FK | Helper being installed           |
| slash_command           | TEXT    | e.g., "summarize" for /summarize |
| default_channel_id      | TEXT    | Default response channel         |
| is_default              | BOOLEAN | Default helper for workspace     |

### slack_events

Audit log for debugging and monitoring.

| Column     | Type    | Description                          |
| ---------- | ------- | ------------------------------------ |
| event_id   | TEXT PK | Event ID                             |
| team_id    | TEXT    | Source workspace                     |
| event_type | TEXT    | e.g., "slash_command"                |
| payload    | JSONB   | Sanitized event data                 |
| status     | TEXT    | received/processing/completed/failed |
| run_id     | TEXT FK | Linked run if triggered              |

## OAuth Flow

### 1. Initiate Installation

```
GET /v1/slack/oauth/authorize
Headers: Authorization: Bearer <clerk_token>
         X-Tenant-Id: <tenant_id>
```

User is redirected to Slack's OAuth consent screen.

### 2. Callback

```
GET /v1/slack/oauth/callback?code=<code>&state=<state>
```

API exchanges code for tokens, stores installation, redirects to Console.

## Event Handling

### Slash Commands

```
POST /v1/slack/commands
Content-Type: application/x-www-form-urlencoded

team_id=T123&channel_id=C456&user_id=U789&command=/temir&text=
```

Flow:

1. Verify signature via `x-slack-signature` header
2. Find installation for team
3. Open the Temir modal wizard (`views.open`)
4. User selects a helper configured for this workspace
5. Temir renders the helper’s `manifest.inputs[]` as Slack modal blocks (one block per input)
6. On submit, Temir parses + validates inputs (Zod) and creates a run (runs remain atomic; see `docs/interactive-wizards.md`)
7. Temir posts:
   - an ephemeral “running” acknowledgement
   - an in-channel completion message with outputs + Console links (run + receipt)

**Legacy note:** per-helper slash commands are still supported for now, but `/temir` is the primary scalable entrypoint (Slack does not support dynamically creating slash commands per helper).

### Events API

```
POST /v1/slack/events
Content-Type: application/json

{
  "type": "event_callback",
  "team_id": "T123",
  "event": {
    "type": "app_mention",
    "user": "U789",
    "text": "<@U_BOT> summarize this",
    "channel": "C456"
  }
}
```

Supported events:

- `app_mention` - @bot mentions
- `message` - Direct messages
- `app_home_opened` - Home tab opened

### Interactions

```
POST /v1/slack/interactions
Content-Type: application/x-www-form-urlencoded

payload={"type":"block_actions","user":{"id":"U789"},...}
```

Handles:

- `view_submission` for modal step transitions and final submit
- `block_suggestion` for `external_select` option loading (large enums / picker-backed fields)
- `block_actions` for button clicks and other interactive elements

## Per‑User OAuth Connectors (e.g., GA4)

Slack workspace installation (bot OAuth) is **not** sufficient for connectors where each Slack user must connect their own account (GA4, Gmail, etc.).

We standardize this as **per‑user Connector Grants** keyed by:

- `tenant_id` (derived from the Slack installation mapping)
- `actor_id = slack:{team_id}:{user_id}`
- `connector` (e.g., `ga4`)

See:

- `docs/connectors-and-grants.md` (model + storage + Tool Proxy resolution)
- `docs/oauth2-surface-flows.md` (Slack connect + callback + resumption behavior)
- `docs/interactive-wizards.md` (Slack modal wizards and dynamic inputs)

### Connect UX

When a user triggers a helper that requires a connector grant:

1. Check grant exists for `(tenant_id, actor_id, connector)`.
2. If missing, respond ephemerally with a **Connect** button (opens a browser OAuth2 flow).
3. After callback, post a DM/ephemeral “Connected” message and instruct the user to continue.

**Note:** Slack `trigger_id` expires quickly. Auto-opening the wizard modal after OAuth should be treated as best‑effort; always support “re-run the command”.

### Multi‑step pickers (Slack modals)

Dynamic pickers (e.g., GA4 property → metrics/dimensions) should use:

- `external_select` / `multi_external_select` blocks, backed by fast discovery endpoints with caching.
- `views.update` to progressively reveal dependent fields and validate selections.

The wizard must resolve final, stable IDs before creating a run. The run remains atomic.

#### Picker Registry

Slack pickers should not be implemented ad-hoc per helper. They must be backed by the **Picker Registry** so that:

- latency/caching requirements are enforced consistently
- pickers are reusable across thousands of helpers
- tenants can define private (declarative) picker variants without code
- community contributions are possible via reviewed inclusion

See `docs/picker-registry.md`.

## Security

### Signature Verification

All Slack requests include:

- `x-slack-signature`: HMAC-SHA256 signature
- `x-slack-request-timestamp`: Unix timestamp

Verification:

1. Check timestamp is within 5 minutes
2. Compute expected signature: `v0=HMAC-SHA256(v0:timestamp:body)`
3. Compare with `timingSafeEqual`

### OAuth State

State parameter is encrypted with tenant info:

```
state = base64url(JSON) + "." + HMAC-SHA256(JSON, secret)
```

Contains:

- tenantId
- userId
- nonce
- expiresAt (10 minutes)

## Configuration

### Required Environment Variables

```bash
# Slack App Credentials (from api.slack.com/apps)
SLACK_CLIENT_ID=<client_id>
SLACK_CLIENT_SECRET=<client_secret>
SLACK_SIGNING_SECRET=<signing_secret>

# OAuth callback URL (must match Slack app config)
SLACK_REDIRECT_URI=https://api.temir.ai/v1/slack/oauth/callback

# Optional: Custom state encryption secret
SLACK_STATE_SECRET=<random_32_byte_hex>

# Console URL for redirect after OAuth
CONSOLE_URL=https://console.temir.ai
```

### Slack App Configuration

1. Create app at https://api.slack.com/apps
2. Configure OAuth scopes:
   - `commands`
   - `chat:write`
   - `chat:write.public`
   - `app_mentions:read`
   - `im:history`, `im:read`, `im:write`
   - `users:read`
   - `files:read`
3. Set redirect URL to `SLACK_REDIRECT_URI`
4. Enable Events API with URL: `https://api.temir.ai/v1/slack/events`
5. Subscribe to events: `app_mention`, `message.im`, `app_home_opened`
6. Create slash commands as needed

## API Reference

### Management Endpoints

#### List Installations

```
GET /v1/slack/installations
Headers: Authorization: Bearer <token>
         X-Tenant-Id: <tenant_id>

Response: { installations: [...] }
```

#### Get Installation Details

```
GET /v1/slack/installations/:slackInstallationId
Headers: Authorization: Bearer <token>
         X-Tenant-Id: <tenant_id>

Response: { installation: {...}, helpers: [...] }
```

#### Configure Helper

```
POST /v1/slack/installations/:slackInstallationId/helpers
Headers: Authorization: Bearer <token>
         X-Tenant-Id: <tenant_id>
Body: {
  "helperId": "slack-summarizer",
  "slashCommand": "summarize",
  "isDefault": true
}

Response: { slackHelperInstallId: "...", ... }
```

#### Update Helper Config

```
PUT /v1/slack/installations/:slackInstallationId/helpers/:slackHelperInstallId
Headers: Authorization: Bearer <token>
         X-Tenant-Id: <tenant_id>
Body: { "slashCommand": "sum", "isDefault": false }
```

#### Remove Helper

```
DELETE /v1/slack/installations/:slackInstallationId/helpers/:slackHelperInstallId
```

#### Disconnect Installation

```
DELETE /v1/slack/installations/:slackInstallationId
```

## Testing Locally

### 1. Set up ngrok for webhook forwarding

```bash
ngrok http 4000
```

### 2. Update Slack app URLs

- OAuth Redirect: `https://<ngrok>.ngrok.io/v1/slack/oauth/callback`
- Events URL: `https://<ngrok>.ngrok.io/v1/slack/events`
- Commands URL: `https://<ngrok>.ngrok.io/v1/slack/commands`
- Interactions URL: `https://<ngrok>.ngrok.io/v1/slack/interactions`

### 3. Set environment variables

```bash
export SLACK_CLIENT_ID=<your_client_id>
export SLACK_CLIENT_SECRET=<your_client_secret>
export SLACK_SIGNING_SECRET=<your_signing_secret>
export SLACK_REDIRECT_URI=https://<ngrok>.ngrok.io/v1/slack/oauth/callback
```

### 4. Run the API

```bash
pnpm --filter @temir/api dev
```

### 5. Install app to test workspace

Navigate to: `http://localhost:4000/v1/slack/oauth/authorize` (with auth headers)

## Troubleshooting

### "Invalid Slack signature"

- Ensure raw body middleware is applied
- Check `SLACK_SIGNING_SECRET` matches app config
- Verify timestamp is recent (within 5 min)

### "Tenant context required"

- Include `X-Tenant-Id` header for management endpoints
- OAuth callback uses state parameter for tenant

### "No helper configured"

- Configure a helper via management API
- Set `is_default: true` for fallback

### Events not received

- Check Events API subscription in Slack app
- Verify URL verification succeeded (check logs)
- Ensure ngrok/tunnel is running for local dev
