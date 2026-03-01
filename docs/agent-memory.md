Status: Active
Owner: Platform / Architecture
Created: February 2026
Last Updated: February 2026

# Agent Memory & Adaptation (Layer 3)

Agent Memory enables helpers to **retain context across runs**, **learn from feedback**, and **auto-populate inputs** based on historical patterns. This transforms helpers from stateless functions into adaptive agents that improve with use.

---

## 1) Why Memory Matters

Without memory, every run starts from zero. A helper that processes invoices for Tenant A must re-learn their vendor mappings, chart of accounts, and approval preferences every time. This creates:

- **Redundant interactions** — asking the same clarifying questions repeatedly
- **Inconsistent quality** — no learning from corrections or feedback
- **Wasted compute** — re-discovering context that was established in prior runs
- **Poor UX** — users feel like the system "forgets" everything

Memory solves this by giving helpers structured, scoped, auditable persistence across runs.

## 2) Design Principles

1. **Memory is opt-in** — Helpers must declare memory usage in their manifest. Stateless helpers remain stateless.
2. **Memory is scoped** — Global, tenant, user, or session. Never leaked across boundaries.
3. **Memory is auditable** — Tenants can view, export, and delete their memory data.
4. **Memory is bounded** — TTLs, max entries, and token budgets prevent unbounded growth.
5. **Memory is not a database** — It's a context layer for AI agents, not a general-purpose storage system.

## 3) Manifest Declaration

```json
{
  "schema": "temir.manifest.v1",
  "name": "invoice-processor",
  "memory": {
    "enabled": true,
    "namespaces": [
      {
        "name": "vendor-mappings",
        "description": "Learned vendor name → ID mappings for this tenant",
        "scope": "tenant",
        "max_entries": 500,
        "ttl_seconds": 0
      },
      {
        "name": "user-preferences",
        "description": "Per-user formatting and approval preferences",
        "scope": "user",
        "max_entries": 50,
        "ttl_seconds": 7776000
      },
      {
        "name": "session-context",
        "description": "Working context within a multi-run session",
        "scope": "session",
        "max_entries": 100,
        "ttl_seconds": 3600
      }
    ],
    "feedback": {
      "enabled": true,
      "types": ["thumbs", "correction"],
      "adaptive": true
    },
    "context_sources": ["run_history", "interaction_history", "feedback_history"],
    "max_context_tokens": 8192
  }
}
```

### Memory Scopes

| Scope | Description | Lifetime | Example |
| --- | --- | --- | --- |
| `global` | Shared across all tenants | Permanent (until TTL) | Model calibration data, universal mappings |
| `tenant` | Scoped to a single tenant | Per-tenant lifecycle | Vendor mappings, chart of accounts, templates |
| `user` | Scoped to a user within a tenant | Per-user lifecycle | Personal preferences, approval patterns |
| `session` | Scoped to a conversation/session | Ephemeral (short TTL) | Working context in multi-run flows |

### Feedback Types

| Type | Input | Use Case |
| --- | --- | --- |
| `rating` | 1-5 score | General quality assessment |
| `thumbs` | Up/down | Quick binary signal |
| `text` | Free-form text | Detailed feedback |
| `correction` | Output field → corrected value | Structured learning signal |

## 4) Runtime Flow

### Context Assembly (Before Run)

```
┌────────────────────────────────────────────────────────────────┐
│                    Context Assembly Pipeline                    │
├────────────────────────────────────────────────────────────────┤
│                                                                │
│  1. Run creation request received                              │
│     │                                                          │
│  2. Check manifest.memory.enabled                              │
│     │                                                          │
│  3. Query memory namespaces                                    │
│     ├── vendor-mappings (tenant scope)                         │
│     ├── user-preferences (user scope)                          │
│     └── session-context (session scope, if session_id present) │
│     │                                                          │
│  4. Query context sources                                      │
│     ├── run_history: last N runs for this tenant/helper        │
│     ├── interaction_history: past interaction responses         │
│     └── feedback_history: corrections and ratings              │
│     │                                                          │
│  5. Assemble RunContext                                        │
│     ├── Rank by relevance (recency, confidence, semantic)      │
│     ├── Truncate to max_context_tokens                         │
│     └── Inject into workflow input as memoryContext             │
│     │                                                          │
│  6. Run starts with assembled context                          │
│                                                                │
└────────────────────────────────────────────────────────────────┘
```

### Memory Write (During/After Run)

Helpers write memories via Temporal signals during execution:

```typescript
// Inside a helper's execution logic
await writeMemory({
  namespace: 'vendor-mappings',
  key: 'acme-corp',
  value: { vendor_id: 'xero_v_123', confidence: 0.95 },
  scope: 'tenant',
  scopeId: tenantId,
});
```

The workflow buffers memory writes and commits them via an activity after the run succeeds. Failed runs do not commit memory (preventing learning from errors).

### Feedback Collection (After Run)

```
POST /v1/runs/:runId/feedback
Authorization: Bearer <token>
Content-Type: application/json

{
  "type": "correction",
  "corrections": {
    "vendor_name": "ACME Corporation",
    "total_amount": 1250.00
  },
  "text": "The vendor name was slightly wrong, and the total was off by $50"
}
```

Feedback is stored and (if `adaptive: true`) fed into the context assembly pipeline for future runs.

## 5) Storage Architecture

### Memory Store

Memory entries are stored in PostgreSQL with optional vector embeddings for semantic retrieval:

```sql
CREATE TABLE app_control.agent_memories (
  entry_id     TEXT PRIMARY KEY,
  helper_id    TEXT NOT NULL,
  namespace    TEXT NOT NULL,
  scope        TEXT NOT NULL,  -- global, tenant, user, session
  scope_id     TEXT NOT NULL,
  key          TEXT NOT NULL,
  value        JSONB NOT NULL,
  embedding    VECTOR(1536),   -- pgvector for semantic retrieval
  source_run_id TEXT,
  confidence   REAL CHECK (confidence >= 0 AND confidence <= 1),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ,
  
  CONSTRAINT unique_memory_key UNIQUE (helper_id, namespace, scope, scope_id, key)
);

CREATE INDEX idx_memories_lookup
  ON app_control.agent_memories(helper_id, namespace, scope, scope_id);
CREATE INDEX idx_memories_expiry
  ON app_control.agent_memories(expires_at) WHERE expires_at IS NOT NULL;
```

### Feedback Store

```sql
CREATE TABLE app_control.run_feedback (
  feedback_id  TEXT PRIMARY KEY,
  run_id       TEXT NOT NULL REFERENCES app_control.runs(run_id),
  helper_id    TEXT NOT NULL,
  tenant_id    TEXT NOT NULL,
  actor_id     TEXT NOT NULL,
  type         TEXT NOT NULL,  -- rating, thumbs, text, correction
  rating       INT CHECK (rating >= 1 AND rating <= 5),
  thumbs       TEXT CHECK (thumbs IN ('up', 'down')),
  text_content TEXT,
  corrections  JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_feedback_helper_tenant
  ON app_control.run_feedback(helper_id, tenant_id);
CREATE INDEX idx_feedback_run
  ON app_control.run_feedback(run_id);
```

## 6) API Endpoints

### Memory Management

```
# List memories for a helper/tenant
GET /v1/helpers/:helperId/memory?tenantId=xxx&namespace=vendor-mappings
Authorization: Bearer <token>

# Get specific memory entry
GET /v1/helpers/:helperId/memory/:entryId?tenantId=xxx
Authorization: Bearer <token>

# Delete memory entry
DELETE /v1/helpers/:helperId/memory/:entryId?tenantId=xxx
Authorization: Bearer <token>

# Bulk delete (e.g., GDPR right-to-erasure)
DELETE /v1/helpers/:helperId/memory?tenantId=xxx&scope=user&scopeId=user_123
Authorization: Bearer <token>

# Export tenant memory (GDPR data portability)
GET /v1/tenants/:tenantId/memory/export
Authorization: Bearer <token>
```

### Feedback

```
# Submit feedback
POST /v1/runs/:runId/feedback
Authorization: Bearer <token>

# Get feedback for a run
GET /v1/runs/:runId/feedback?tenantId=xxx
Authorization: Bearer <token>

# Helper-level feedback summary
GET /v1/helpers/:helperId/feedback/summary?tenantId=xxx
Authorization: Bearer <token>

Response:
{
  "helperId": "invoice-processor",
  "totalRuns": 150,
  "feedbackCount": 42,
  "averageRating": 4.2,
  "thumbsUpRate": 0.88,
  "correctionRate": 0.15,
  "topCorrections": [
    { "field": "vendor_name", "count": 8 },
    { "field": "total_amount", "count": 5 }
  ]
}
```

## 7) Context Injection

The assembled context is injected into the workflow input and made available to the helper at runtime:

```json
{
  "memoryContext": {
    "memories": [
      {
        "namespace": "vendor-mappings",
        "key": "acme-corp",
        "value": { "vendor_id": "xero_v_123", "confidence": 0.95 },
        "updated_at": "2026-02-27T10:00:00Z"
      }
    ],
    "run_history": [
      {
        "run_id": "run_prev_1",
        "status": "succeeded",
        "inputs_summary": "Invoice from ACME Corp, $1200",
        "outputs_summary": "Created Xero bill XB-001",
        "feedback": "thumbs_up",
        "created_at": "2026-02-27T09:00:00Z"
      }
    ],
    "total_tokens": 1234,
    "assembled_at": "2026-02-28T10:00:00Z"
  }
}
```

For L1 webhook helpers, this context is passed as part of the webhook payload.
For L2/L3 container helpers, it's injected as an environment variable or mounted file.

## 8) Adaptive Behavior

When `feedback.adaptive: true`, the helper's behavior evolves based on collected feedback:

1. **Corrections** → Update memory entries with corrected values, increasing confidence over time
2. **Negative feedback** → Flag entries for review, decrease confidence
3. **Positive feedback** → Increase confidence of associated memory entries
4. **Pattern detection** → If the same correction is made 3+ times, auto-apply in future runs

The adaptation loop:

```
Run N: Extract "ACME Corp" → vendor_id: null (no memory)
         User corrects: vendor_id should be "xero_v_123"
         Memory write: { key: "acme-corp", value: { vendor_id: "xero_v_123" }, confidence: 0.7 }

Run N+1: Extract "ACME Corp" → memory hit: vendor_id = "xero_v_123" (confidence: 0.7)
          Still asks for confirmation (confidence < threshold)
          User confirms → confidence: 0.85

Run N+2: Extract "ACME Corp" → memory hit: vendor_id = "xero_v_123" (confidence: 0.85)
          Auto-applies (confidence ≥ threshold)
          No interaction needed
```

## 9) Privacy and Compliance

| Requirement | Implementation |
| --- | --- |
| **Data isolation** | Memory scoped to tenant; no cross-tenant leakage |
| **Right to erasure (GDPR Art. 17)** | Bulk delete by tenant/user/scope |
| **Data portability (GDPR Art. 20)** | Export endpoint with structured JSON |
| **Consent** | Memory requires opt-in via manifest declaration |
| **Transparency** | Memory entries visible to tenant admins |
| **Retention limits** | TTL enforcement, max entry counts, expiry cleanup |
| **Encryption** | Memory values encrypted at rest (AES-256-GCM) |

## 10) Receipts

Memory operations are recorded in the receipt:

```json
{
  "steps": [
    {
      "name": "context_assembly",
      "system": "memory",
      "duration_ms": 45,
      "summary": "Retrieved 12 memories (1234 tokens), 3 run history entries",
      "metadata": {
        "namespaces_queried": ["vendor-mappings", "user-preferences"],
        "memories_retrieved": 12,
        "context_tokens": 1234
      }
    },
    { "name": "process_invoice", "system": "openai", "duration_ms": 3200 },
    {
      "name": "memory_commit",
      "system": "memory",
      "duration_ms": 15,
      "summary": "Wrote 2 memory entries",
      "metadata": {
        "entries_written": 2,
        "namespaces": ["vendor-mappings"]
      }
    }
  ]
}
```

## 11) Implementation Checklist

- [ ] Add `MemoryConfigSchema` to manifest (✅ schema added)
- [ ] Add `MemoryEntry`, `RunFeedback`, `RunContext` schemas (✅ schemas added)
- [ ] Add `agent_memories` table migration
- [ ] Add `run_feedback` table migration
- [ ] Implement context assembly service (query memories + history)
- [ ] Implement memory write activity in Temporal worker
- [ ] Implement feedback API endpoints
- [ ] Implement memory CRUD API endpoints
- [ ] Add memory export endpoint (GDPR)
- [ ] Add confidence tracking and adaptive behavior
- [ ] Console UI: memory viewer for tenant admins
- [ ] Console UI: feedback widget in run detail
- [ ] Add pgvector for semantic retrieval (optional, Phase 2)
- [ ] Add TTL cleanup job (cron)
- [ ] Observability: memory hit rate, context assembly latency

## Changelog

- February 2026: Initial design. Schema, storage, API surface, and privacy model defined.
