Status: Draft  
Owner: Platform / Product  
Created: December 2025  
Last Updated: December 2025

# MCP Gateway (Temir Surface)

## 1) What we are trying to achieve

Make Temir helpers usable from **any AI client that supports MCP**, without building a custom integration per client.

In plain terms:

- A desktop AI app (or IDE AI) asks: “What tools can I use?”
- Temir answers with a list of helpers (as tools).
- The AI calls a tool; Temir runs the helper using the existing run pipeline.
- Temir returns outputs and a receipt link (proof + cost + audit).

This turns Temir into a **network entry point**: different clients can call the same helpers through the same guardrails,
billing, and receipts.

## 2) What this is (and what it is not)

**This is:**

- A new “front door” (surface) that translates MCP tool calls into Temir runs.
- A thin gateway that reuses existing Temir capabilities: installs, runs, receipts, policies, ledger.

**This is not:**

- A rewrite of run orchestration, receipts, or billing.
- A way to bypass permissions or run unknown code.
- A “chat agent platform”. Temir remains focused on atomic runs with receipts.

## 3) Practical example

User is in an MCP-capable AI client and asks:

> “Turn this invoice PDF into a draft bill in Xero and send a confirmation message.”

The AI client does:

1. Request tool list from Temir (tools = installed helpers for this tenant).
2. Pick a tool like `invoice_to_xero_bill`.
3. Call the tool with inputs (file id / uploaded file reference, vendor name, due date).

Temir does:

1. Validate the caller is allowed to run that helper for that tenant.
2. Map the helper to an **install** (install contains tenant config/policy).
3. Start a normal Temir run (Temporal, host execution, tool proxies).
4. Return result + receipt link.

## 4) Architecture (high level)

```
MCP client (IDE/Desktop/Service)
          │
          ▼
  temir-mcp-gateway (new service)
          │
          ▼
      Temir API  ──► Temporal worker / host-agent / proxies
          │
          ▼
   Receipts + Ledger (same as today)
```

Key point: the gateway never “executes helpers”. It only requests runs from the Temir API.

## 5) Security model (non-negotiable)

1. **Default deny**
   - The gateway must only expose helpers that the tenant/admin has explicitly allowed for MCP access.

2. **Tenant-scoped authentication**
   - The gateway must authenticate the caller and resolve a tenant + permissions.
   - The long-term model is “integration keys” created in Console, scoped to a tenant and allowed helpers.

3. **Policy enforcement stays in the run path**
   - Budgets, allowed domains/connectors, timeouts, data-class restrictions must be enforced exactly as they are for
     Slack/Console runs.
   - The gateway must not introduce a side channel that bypasses Run Token enforcement in hosts/proxies.

4. **Human approval for risky actions**
   - For actions with real side effects (send money, write to prod, delete data), the gateway must use a two-step flow:
     “draft/propose” → “approve” → “execute”.
   - Do not pause running workflows waiting for humans.

## 6) Minimal viable scope (MVP)

We can ship an MVP MCP gateway in a way that does not disturb the existing platform:

- **Tools list**: surface only helpers installed for the tenant and approved for MCP.
- **Tool call**: start a run using the existing `/v1/runs` API; return outputs + receipt link.
- **No new execution modes**: runs still execute via the current L1/L2 infrastructure.
- **Observability**: tag runs with `metadata.source = "mcp"` (and later add `surface = mcp` when fully wired).

## 7) Implementation plan (phased)

### Phase 0 (now): documentation + scaffolding

- Add this document.
- Add a placeholder `apps/proxies/mcp-gateway` service that provides health + stub endpoints and deployment wiring.

### Phase 1: internal/controlled MCP gateway

- Implement MCP tool listing and tool execution mapping to Temir runs.
- Require an authenticated Temir user session (or a private integration token) for initial rollout.
- Restrict to a small allow-list of “safe” helpers.

### Phase 2: tenant integration keys + approvals

- Add tenant-scoped “integration keys” in Console (create/revoke, helper allow-list, budgets).
- Add approval flows for risky tools (two-step execution).
- Add streaming updates (map Temir run events into MCP-friendly responses).

## 8) Code location / wiring

- Service: `apps/proxies/mcp-gateway`
- Container: `Dockerfile.mcp-gateway`
- Local infra: `docker-compose.yml` under `--profile services`

## 9) Related docs

- Sub-runs / delegation: `docs/sub-runs.md`
- Human approvals: `docs/approvals.md`
- Execution plane and host network direction (incl. deferred “DePIN”): `docs/native-execution.md`

## 10) MVP HTTP endpoints (examples)

### Create an integration key (tenant admin only)

This is done by a tenant admin in Console (or via API) and the token is shown once.

```
POST /v1/integration-keys?tenantId=tenant_123
Authorization: Bearer <clerk_jwt>

{
  "name": "cursor-mcp",
  "allowedHelperIds": ["invoice_to_xero_bill", "summarize_pdf"],
  "dailyBudgetMinor": 5000,
  "currency": "USD",
  "actorId": "clerk:user_123"
}
```

Response returns `token` (store it securely):

```
{ "integrationKeyId": "ik_…", "token": "temir_ik_…", "tokenPrefix": "temir_ik_…", "createdAt": "…" }
```

### List tools (external client)

```
GET /mcp/tools
Authorization: Bearer temir_ik_…
```

### Run a tool (external client)

```
POST /mcp/tools/<helperId>/call
Authorization: Bearer temir_ik_…

{
  "inputs": { "text": "Hello" }
}
```

Temir returns a `runId`. Poll it until it is `succeeded` (or `failed`):

```
GET /mcp/runs/<runId>
Authorization: Bearer temir_ik_…
```
