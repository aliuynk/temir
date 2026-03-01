Status: Active
Owner: Platform / Architecture
Created: February 2026
Last Updated: February 2026

# Interaction Streams (Layer 1)

Interaction Streams enable **bidirectional, mid-run communication** between a running helper and external actors (humans or agents). This is the foundational layer of Temir's agent evolution.

---

## 1) The Problem

The original Temir model is strictly atomic: inputs are fully resolved before a run starts, and outputs are delivered after it completes. This prevents helpers from:

- Asking clarifying questions when inputs are ambiguous
- Requesting human confirmation before irreversible actions
- Presenting partial results for steering
- Adapting behavior based on mid-run feedback

The approvals doc (`docs/approvals.md`) introduced a two-run workaround (propose → approve → execute), but this is heavyweight for simple confirmations and doesn't support iterative refinement.

## 2) Design Principles

1. **Interaction is declarative** — Helpers declare interaction points in their manifest. The platform knows about them before the run starts.
2. **Interaction is bounded** — Every interaction has a timeout and a default action. Runs never hang indefinitely.
3. **Interaction is auditable** — Every interaction request and response is recorded as a run event with actor attribution.
4. **Interaction preserves billing** — The run's price is determined at creation. Interactions don't change the charge (but may affect execution cost for L2/L3 runs due to extended duration).
5. **Backward compatible** — Helpers with no interactions work exactly as before.

## 3) Manifest Declaration

Helpers declare interaction points in their manifest:

```json
{
  "schema": "temir.manifest.v1",
  "name": "invoice-processor",
  "interactions": [
    {
      "name": "confirm-line-items",
      "label": "Confirm extracted line items",
      "description": "Review the extracted line items before creating the bill",
      "trigger": "always",
      "inputs": [
        {
          "type": "json",
          "name": "approved_items",
          "label": "Approved line items",
          "required": true
        },
        {
          "type": "string",
          "name": "notes",
          "label": "Additional notes",
          "required": false
        }
      ],
      "timeout_seconds": 300,
      "timeout_action": "fail",
      "responder": "human",
      "priority": "high",
      "requires_approval": false
    },
    {
      "name": "ambiguous-vendor",
      "label": "Select vendor match",
      "trigger": "on_ambiguity",
      "inputs": [
        {
          "type": "enum",
          "name": "vendor_id",
          "label": "Select the correct vendor",
          "options": [],
          "dynamic": true,
          "required": true
        }
      ],
      "timeout_seconds": 600,
      "timeout_action": "use_defaults",
      "responder": "any",
      "priority": "normal"
    }
  ]
}
```

### Trigger Types

| Trigger | Description |
| --- | --- |
| `always` | Fires every run (e.g., confirmation gates) |
| `conditional` | Fires when `condition_expr` evaluates to true at runtime |
| `on_ambiguity` | Fires when the helper detects ambiguity in its processing |
| `on_error` | Fires when a recoverable error occurs |
| `on_threshold` | Fires when a metric exceeds a threshold (e.g., cost, confidence) |

### Timeout Actions

| Action | Description |
| --- | --- |
| `use_defaults` | Apply default values for all inputs and continue |
| `skip` | Skip the interaction and continue without its inputs |
| `fail` | Fail the run (safest for critical confirmations) |
| `auto_approve` | Treat as approved (only for `requires_approval: true` interactions) |

## 4) Runtime Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Interaction Stream Flow                               │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  1. Run starts (inputs resolved, status=running)                        │
│     │                                                                    │
│  2. Helper reaches interaction point                                    │
│     │                                                                    │
│  3. Workflow emits InteractionRequest                                   │
│     ├──► Run status → awaiting_interaction                              │
│     ├──► SSE/WebSocket event → interaction_requested                    │
│     └──► Temporal: workflow.condition() waits for signal                │
│                                                                          │
│  4. Surface renders interaction UI                                      │
│     ├── Console: Inline form in run detail view                         │
│     ├── Slack: Modal or thread reply                                    │
│     ├── Hosted: Stepper step within run view                            │
│     └── API/Agent: POST /v1/runs/:id/interactions/:interactionId       │
│                                                                          │
│  5. User/Agent responds                                                 │
│     ├──► POST response to API                                           │
│     ├──► API validates response against interaction schema              │
│     └──► API sends INTERACTION_RESPONSE_SIGNAL to Temporal              │
│                                                                          │
│  6. Workflow resumes                                                    │
│     ├──► Run status → running                                           │
│     ├──► Interaction response recorded as run event                     │
│     └──► Helper continues with response data                            │
│                                                                          │
│  7. Run completes (or reaches next interaction point → repeat 2-6)     │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

## 5) Temporal Implementation

Interaction points map naturally to Temporal's signal-and-wait pattern:

```typescript
// Inside the run orchestrator workflow
async function handleInteraction(
  input: RunWorkflowInput,
  interactionPoint: InteractionPoint,
  context: Record<string, unknown>,
): Promise<InteractionResponsePayload | null> {
  const interactionId = `int_${randomUUID()}`;
  const deadline = new Date(Date.now() + interactionPoint.timeout_seconds * 1000);

  // Emit interaction request (recorded as run event by activity)
  await activities.emitInteractionRequest({
    interactionId,
    runId: input.runId,
    interactionName: interactionPoint.name,
    prompt: interactionPoint.label ?? interactionPoint.description ?? '',
    context,
    inputs: interactionPoint.inputs,
    deadline: deadline.toISOString(),
    responder: interactionPoint.responder,
    priority: interactionPoint.priority,
    requiresApproval: interactionPoint.requires_approval,
    sequence: currentSequence++,
  });

  // Wait for response signal or timeout
  let response: InteractionResponsePayload | null = null;
  setHandler(interactionResponseSignal, (payload) => {
    if (payload.interactionId === interactionId) {
      response = payload;
    }
  });

  const timedOut = !(await condition(() => response !== null, interactionPoint.timeout_seconds * 1000));

  if (timedOut) {
    // Apply timeout action
    switch (interactionPoint.timeout_action) {
      case 'use_defaults': return buildDefaultResponse(interactionPoint);
      case 'skip': return null;
      case 'fail': throw ApplicationFailure.nonRetryable('Interaction timed out');
      case 'auto_approve': return { action: 'respond', data: {} };
    }
  }

  return response;
}
```

## 6) API Endpoints

### Request Interaction Response

```
POST /v1/runs/:runId/interactions/:interactionId
Authorization: Bearer <token>
Content-Type: application/json

{
  "action": "respond",
  "data": {
    "approved_items": [...],
    "notes": "Looks good"
  },
  "message": "Approved with minor edits"
}
```

### Get Active Interaction

```
GET /v1/runs/:runId/interaction
Authorization: Bearer <token>

Response:
{
  "interactionId": "int_abc",
  "interactionName": "confirm-line-items",
  "prompt": "Review the extracted line items before creating the bill",
  "inputs": [...],
  "context": { "extracted_items": [...] },
  "deadline": "2026-02-28T10:05:00Z",
  "priority": "high"
}
```

### List Pending Interactions (Tenant-wide)

```
GET /v1/interactions?tenantId=xxx&status=pending
Authorization: Bearer <token>

Response:
{
  "interactions": [
    {
      "interactionId": "int_abc",
      "runId": "run_123",
      "helperName": "invoice-processor",
      "interactionName": "confirm-line-items",
      "priority": "high",
      "deadline": "2026-02-28T10:05:00Z"
    }
  ]
}
```

## 7) Bidirectional Event Channel

SSE is unidirectional (server → client). For interaction streams, we upgrade to **WebSocket** while maintaining SSE backward compatibility.

### WebSocket Channel

```
WS /v1/runs/:runId/stream?tenantId=xxx&token=<jwt>

// Server → Client events:
{ "type": "status", "data": { "status": "running", ... } }
{ "type": "interaction_requested", "data": { "interactionId": "int_abc", ... } }
{ "type": "output_chunk", "data": { "field": "summary", "chunk": "The invoice..." } }

// Client → Server messages:
{ "type": "interaction_response", "data": { "interactionId": "int_abc", "action": "respond", ... } }
```

### SSE Fallback

Existing SSE endpoints remain operational. Interaction-capable clients should use WebSocket; SSE clients will see `awaiting_interaction` status events and must use the REST API to respond.

## 8) Surface Rendering

### Console

```
┌─────────────────────────────────────────────────────────┐
│  Run: invoice-processor                    ⏳ Running    │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  Step 1: Extract fields ✅                              │
│  Step 2: Match vendor ✅                                │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │  🔔 Confirm extracted line items                   │  │
│  │                                                    │  │
│  │  The following items were extracted:                │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │ Item          │ Qty │ Price   │ Total       │  │  │
│  │  │ Widget A      │ 10  │ $5.00   │ $50.00      │  │  │
│  │  │ Widget B      │ 5   │ $12.00  │ $60.00      │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  │                                                    │  │
│  │  Notes: [________________]                         │  │
│  │                                                    │  │
│  │  [Approve & Continue]    [Edit Items]   [Abort]    │  │
│  │                                                    │  │
│  │  ⏱️ Expires in 4:32                                │  │
│  └────────────────────────────────────────────────────┘  │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

### Slack

- Interaction requests appear as **threaded messages** in the run's channel.
- Users respond via **Block Kit buttons/modals**.
- Responses are sent to the API, which signals the Temporal workflow.

### API / Agent Callers

- Callers poll `GET /v1/runs/:id` and check for `status: awaiting_interaction`.
- Or subscribe to WebSocket/SSE and react to `interaction_requested` events.
- Respond via `POST /v1/runs/:id/interactions/:interactionId`.

## 9) Receipts

Interactions are recorded in the receipt's `steps` array:

```json
{
  "steps": [
    { "name": "extract_fields", "system": "openai", "duration_ms": 2300 },
    {
      "name": "interaction:confirm-line-items",
      "system": "human",
      "duration_ms": 45000,
      "summary": "User approved 2 line items with minor edits",
      "metadata": {
        "interaction_id": "int_abc",
        "responder_type": "human",
        "responder_id": "user_xyz",
        "action": "respond"
      }
    },
    { "name": "create_bill", "system": "xero", "duration_ms": 1200 }
  ]
}
```

## 10) Database Schema Additions

```sql
-- Interaction tracking
CREATE TABLE app_control.run_interactions (
  interaction_id   TEXT PRIMARY KEY,
  run_id           TEXT NOT NULL REFERENCES app_control.runs(run_id),
  tenant_id        TEXT NOT NULL,
  interaction_name TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending',  -- pending, responded, timed_out, skipped
  prompt           TEXT,
  context          JSONB,
  inputs_schema    JSONB NOT NULL,
  response_data    JSONB,
  responder_type   TEXT,      -- human, agent
  responder_id     TEXT,
  priority         TEXT NOT NULL DEFAULT 'normal',
  requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  sequence         INT NOT NULL,
  deadline         TIMESTAMPTZ NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at     TIMESTAMPTZ,
  
  CONSTRAINT valid_status CHECK (status IN ('pending', 'responded', 'timed_out', 'skipped'))
);

CREATE INDEX idx_run_interactions_run ON app_control.run_interactions(run_id);
CREATE INDEX idx_run_interactions_tenant_pending 
  ON app_control.run_interactions(tenant_id, status) WHERE status = 'pending';
```

## 11) Implementation Checklist

- [ ] Add `InteractionPointSchema` to manifest (✅ schema added)
- [ ] Add `INTERACTION_RESPONSE_SIGNAL` to Temporal contracts (✅ signal added)
- [ ] Add `awaiting_interaction` run status
- [ ] Implement interaction handler in `runOrchestratorWorkflow`
- [ ] Add `run_interactions` table migration
- [ ] Add interaction REST endpoints (`POST /interactions/:id`, `GET /interaction`)
- [ ] Add tenant-wide pending interactions endpoint
- [ ] Upgrade event channel to WebSocket (with SSE fallback)
- [ ] Console UI: inline interaction form in run detail
- [ ] Slack: interaction rendering via Block Kit
- [ ] Receipt step recording for interactions
- [ ] Observability: interaction metrics (response time, timeout rate)

## Changelog

- February 2026: Initial design. Schema, Temporal signals, and API surface defined.
