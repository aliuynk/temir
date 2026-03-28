Status: Active
Owner: Platform / Standards
Created: February 2026
Last Updated: March 2026
License: Apache 2.0

# Temir Open Protocol Specification v1

**The open standard for trustworthy AI agent execution.**

This specification defines three interoperable protocols for AI agents operating in multi-party environments. Any platform, runtime, or framework can implement these protocols to achieve auditable, safe, and composable agent execution.

---

## Abstract

As AI agents gain autonomy — invoking tools, delegating work, spending budgets, and making decisions — the need for standardized trust primitives becomes critical. This specification defines:

1. **Receipt Protocol** — A signed, verifiable record of what an agent did, what it cost, and who was involved.
2. **Interaction Protocol** — A declarative contract for mid-execution communication between agents and humans.
3. **Delegation Protocol** — A framework for agent-to-agent invocation with cascading trust, budgets, and receipts.

These protocols are designed to be:

- **Framework-agnostic** — Implementable in LangChain, CrewAI, AutoGen, OpenAI Agents, or any custom runtime.
- **Transport-agnostic** — Usable over HTTP, WebSocket, gRPC, or message queues.
- **Language-agnostic** — Defined as JSON schemas with reference implementations in Python and TypeScript.

---

## 1. Receipt Protocol

### 1.1 Purpose

A receipt is an immutable, signed record that answers: **"What did this agent do, and can we prove it?"**

Every agent execution MUST produce a receipt. Receipts enable:

- Regulatory compliance (audit trails for regulated industries)
- Financial reconciliation (cost tracking across multi-agent executions)
- Trust verification (cryptographic proof of execution)
- Dispute resolution (immutable evidence of what happened)

### 1.2 Schema — `temir.receipt.v1`

```json
{
  "schema": "temir.receipt.v1",
  "run_id": "run_abc123",
  "helper": {
    "id": "invoice-processor",
    "version": "1.2.0"
  },
  "tenant_id": "tenant_xyz",
  "surface": "api",
  "timestamps": {
    "start": "2026-02-28T10:00:00.000Z",
    "end": "2026-02-28T10:00:05.234Z"
  },
  "inputs": {
    "invoice_pdf": { "hash": "sha256:abc...", "size_bytes": 45000 }
  },
  "steps": [
    {
      "name": "extract_fields",
      "system": "openai",
      "duration_ms": 2300,
      "summary": "Extracted 3 line items from PDF",
      "cost_minor": 15
    },
    {
      "name": "interaction:confirm_vendor",
      "system": "human",
      "duration_ms": 45000,
      "summary": "User confirmed vendor: ACME Corp",
      "metadata": {
        "interaction_id": "int_def456",
        "responder_type": "human",
        "responder_id": "user_789",
        "action": "respond"
      }
    },
    {
      "name": "create_bill",
      "system": "xero",
      "duration_ms": 1200,
      "summary": "Created draft bill XB-001"
    }
  ],
  "result": {
    "status": "ok",
    "outputs": {
      "vendor": "ACME Corp",
      "bill_id": "XB-001",
      "total": 1250.00
    }
  },
  "costs": {
    "run_minor": 100,
    "tool_minor": 15,
    "platform_take_minor": 20,
    "currency": "USD"
  },
  "royalties": [
    {
      "target": "builder_abc",
      "role": "builder",
      "amount": { "amount_minor": 80, "currency": "USD" }
    }
  ],
  "privacy": {
    "redacted_fields": ["inputs.invoice_pdf"],
    "notes": "File content redacted; hash retained for verification"
  },
  "delegation": {
    "run_group_id": "grp_001",
    "children": [
      {
        "run_id": "run_child_1",
        "helper_id": "xero-bill-creator",
        "receipt_id": "rcpt_child_1",
        "cost_minor": 50,
        "status": "succeeded"
      }
    ],
    "total_delegation_cost_minor": 50,
    "depth": 0,
    "max_depth_reached": 1
  },
  "host": {
    "id": "host-prod-01",
    "runtime": "temir-host-agent v2.1.0",
    "region": "eu-west-1"
  },
  "signature": {
    "alg": "EdDSA",
    "kid": "host-prod-01-key-2026",
    "jws": "eyJhbGciOiJFZERTQSJ9..."
  }
}
```

### 1.3 Requirements

| Requirement | Level | Description |
| --- | --- | --- |
| `schema` field | MUST | Always `temir.receipt.v1` |
| `run_id` | MUST | Globally unique identifier for this execution |
| `timestamps` | MUST | ISO 8601 with timezone; `start` and `end` |
| `result` | MUST | Discriminated union: `status: "ok"` or `status: "error"` |
| `steps` | SHOULD | Ordered array of execution steps with timing |
| `costs` | SHOULD | Cost breakdown in minor currency units |
| `signature` | SHOULD | JWS compact serialization; EdDSA or ES256 |
| `delegation` | SHOULD (if applicable) | Present when the run invoked sub-agents |
| `privacy.redacted_fields` | SHOULD | List of paths that were redacted before storage |
| `host` | SHOULD | Identity and attestation of the execution host |

### 1.4 Signature Verification

Receipts SHOULD be signed using JWS (RFC 7515) with EdDSA (Ed25519) or ES256 (P-256).

Verification process:

1. Fetch the signer's public key from a JWKS endpoint (RFC 7517)
2. Match `signature.kid` to a key in the JWKS
3. Verify the JWS compact serialization against the receipt payload (excluding `signature`)
4. Verify the `host.id` matches the key's subject

```
JWKS Endpoint: GET /.well-known/temir-keys.json
Response: { "keys": [{ "kty": "OKP", "crv": "Ed25519", "kid": "...", "x": "..." }] }
```

### 1.5 Receipt Chain (Delegation)

When an agent delegates to sub-agents, each sub-agent produces its own receipt. The parent receipt includes a `delegation` section that links to child receipts, creating an auditable execution tree.

```
Root Receipt (run_root)
├── delegation.children[0] → Receipt (run_child_1)
│   └── delegation.children[0] → Receipt (run_child_1a)
└── delegation.children[1] → Receipt (run_child_2)
```

The `run_group_id` is shared across all receipts in the same execution tree.

---

## 2. Interaction Protocol

### 2.1 Purpose

The Interaction Protocol enables **controlled, auditable, mid-execution communication** between a running agent and external actors (humans or other agents).

### 2.2 Interaction Point Declaration

Agents declare interaction points in their manifest:

```json
{
  "interactions": [
    {
      "name": "confirm_action",
      "label": "Confirm proposed action",
      "trigger": "always",
      "inputs": [
        { "name": "approved", "type": "boolean", "required": true },
        { "name": "notes", "type": "string", "required": false }
      ],
      "timeout_seconds": 300,
      "timeout_action": "fail",
      "responder": "any",
      "priority": "high",
      "requires_approval": true
    }
  ]
}
```

### 2.3 Interaction Request

When an agent reaches an interaction point, it emits a request:

```json
{
  "type": "interaction_requested",
  "interaction_id": "int_abc123",
  "run_id": "run_xyz",
  "interaction_name": "confirm_action",
  "prompt": "Should I proceed with creating this bill for $1,250?",
  "context": {
    "vendor": "ACME Corp",
    "amount": 1250.00,
    "line_items": [...]
  },
  "dynamic_options": {
    "vendor_id": [
      { "value": "v_123", "label": "ACME Corp" },
      { "value": "v_456", "label": "ACME Corporation Ltd" }
    ]
  },
  "inputs": [...],
  "deadline": "2026-02-28T10:05:00Z",
  "responder": "any",
  "priority": "high",
  "sequence": 1
}
```

### 2.4 Interaction Response

The responder (human or agent) sends back:

```json
{
  "type": "interaction_response",
  "interaction_id": "int_abc123",
  "action": "respond",
  "data": {
    "approved": true,
    "notes": "Looks correct"
  },
  "responder_type": "human",
  "responder_id": "user_789"
}
```

### 2.5 Interaction Actions

| Action | Description |
| --- | --- |
| `respond` | Provide input data and continue execution |
| `skip` | Skip this interaction (if allowed by timeout_action) |
| `abort` | Abort the entire run |

### 2.6 Timeout Behavior

| Timeout Action | Description |
| --- | --- |
| `use_defaults` | Apply default values for all inputs |
| `skip` | Skip the interaction and continue |
| `fail` | Fail the run with a timeout error |
| `auto_approve` | Treat as approved (for `requires_approval` interactions) |

---

## 3. Delegation Protocol

### 3.1 Purpose

The Delegation Protocol enables **safe, budgeted, auditable agent-to-agent invocation** with cascading trust guarantees.

### 3.2 Delegation Request

```json
{
  "type": "delegation_request",
  "parent_run_id": "run_parent",
  "run_group_id": "grp_001",
  "depth": 1,
  "target_helper_id": "xero-bill-creator",
  "target_version": "1.2.0",
  "inputs": {
    "vendor": "ACME Corp",
    "amount": 1250.00
  },
  "budget_ceiling_minor": 200,
  "currency": "USD",
  "timeout_ms": 60000,
  "await_result": true
}
```

### 3.3 Delegation Result

```json
{
  "type": "delegation_result",
  "status": "succeeded",
  "run_id": "run_child_1",
  "outputs": {
    "xero_bill_id": "XB-001"
  },
  "receipt_id": "rcpt_child_1",
  "duration_ms": 1200,
  "cost_minor": 50
}
```

### 3.4 Trust Cascade Rules

1. **Token scoping**: Child tokens MUST NOT have more permissions than the parent. Domains, connectors, and data classes are inherited, never expanded.
2. **Budget propagation**: `child.budget_ceiling ≤ parent.remaining_budget`. Hard enforcement, no exceptions.
3. **Depth limiting**: `child.depth < max_delegation_depth`. Prevents infinite recursion.
4. **Allow-list enforcement**: Delegation targets MUST be in the parent's `delegation.allowed_helpers` or `delegation.allowed_categories`.
5. **Timeout propagation**: `child.timeout ≤ parent.remaining_timeout`.

### 3.5 Negotiation (Optional)

Agents supporting the `negotiation` protocol can engage in multi-round term negotiation before committing to a delegation:

```json
{ "phase": "propose",  "terms": { "budget_ceiling_minor": 200 }, "round": 1 }
{ "phase": "counter",  "terms": { "budget_ceiling_minor": 300 }, "round": 2 }
{ "phase": "accept",   "terms": { "budget_ceiling_minor": 250 }, "round": 3 }
```

---

## 4. Transport Bindings

### 4.1 HTTP/REST

```
POST /v1/runs                                    # Start execution
GET  /v1/runs/:id                                # Get status
POST /v1/runs/:id/interactions/:interactionId    # Respond to interaction
GET  /v1/run-groups/:groupId                     # Get execution tree
GET  /v1/receipts/:runId                         # Get receipt
POST /v1/receipts/verify                         # Verify receipt
GET  /.well-known/temir-keys.json                # Public JWKS
```

### 4.2 WebSocket

```
WS /v1/runs/:id/stream

Server → Client: { "type": "status|interaction_requested|delegation_started|output_chunk" }
Client → Server: { "type": "interaction_response|abort" }
```

### 4.3 Server-Sent Events (Fallback)

```
GET /v1/runs/:id/events
Accept: text/event-stream

event: status
data: {"status": "running"}

event: interaction_requested
data: {"interaction_id": "int_abc", "prompt": "..."}
```

---

## 5. Conformance Levels

| Level | Name | Requirements |
| --- | --- | --- |
| **Level 0** | Basic | Produce receipts with `run_id`, `timestamps`, `result` |
| **Level 1** | Signed | Level 0 + JWS signature on receipts |
| **Level 2** | Interactive | Level 1 + support interaction protocol |
| **Level 3** | Composable | Level 2 + support delegation protocol with receipt chaining |
| **Level 4** | Adaptive | Level 3 + support memory and feedback protocols |
| **Level 5** | Universal | Level 4 + support model adapter protocol with cost event streaming |

Implementations SHOULD declare their conformance level in their agent manifest or capability advertisement.

---

## 6. Reference Implementations

| Implementation | Language | Repository | Protocols Covered |
| --- | --- | --- | --- |
| `temir-sdk` | Python | `packages/sdk-python` | Receipt, Interaction, Delegation, Adapter |
| `@temir/schemas` | TypeScript | `packages/protocol` | All (Receipt, Interaction, Delegation, Memory, Adapter, Cost) |
| `@temir/temporal-contracts` | TypeScript | `packages/temporal-contracts` | Temporal signal payloads for all protocols |
| `temir.adapters` | Python | `packages/sdk-python/temir/adapters/` | Adapter (HTTP, Streaming implementations) |

---

## 7. Security Considerations

1. **Receipt integrity**: Receipts SHOULD be signed and the signature SHOULD be verified before trusting the content.
2. **Token scoping**: Run tokens SHOULD use short TTLs (≤60s) and minimum necessary permissions.
3. **Budget enforcement**: Budget limits MUST be enforced server-side, never client-side only.
4. **Tenant isolation**: Memory, receipts, and run data MUST be isolated by tenant.
5. **Redaction**: Sensitive inputs SHOULD be redacted in receipts; hashes MAY be retained for integrity verification.
6. **Domain allow-lists**: Outbound network access SHOULD be restricted to declared domains.

---

## 8. Model Adapter Protocol

### 8.1 Purpose

The Model Adapter Protocol enables **protocol-agnostic invocation of any AI model** with normalized events, cost tracking, and receipt fragment generation. It extends the Receipt Protocol with per-invocation audit trails and the Interaction Protocol with model-level mid-execution communication.

### 8.2 Adapter Types

| Adapter | Transport | Example |
| --- | --- | --- |
| `http` | Request/response REST | Hugging Face Inference API, custom endpoints |
| `streaming` | SSE/chunked transfer | OpenAI Chat Completions, Anthropic Messages |
| `websocket` | Bidirectional frames | Real-time interactive models |
| `grpc` | Protocol Buffers | TensorFlow Serving, Triton |
| `async_job` | Submit + poll/callback | Stable Diffusion, video generation |
| `file_exchange` | Upload input → download output | Batch processing, large media |
| `embedded` | In-process function call | Local models (ONNX, llama.cpp) |
| `custom` | Builder-defined | Any protocol not covered above |

### 8.3 Adapter Event Stream

Every model invocation produces an ordered stream of events:

```
adapter_started → adapter_progress* → adapter_chunk* → adapter_cost_tick* → adapter_completed|adapter_failed
```

Events follow the same transport bindings as §4 (HTTP, WebSocket, SSE). Each event includes `run_id`, `invocation_id`, and `timestamp` for correlation.

### 8.4 Receipt Fragment

Each model invocation produces a `ReceiptFragment` that is linked to the parent run receipt via `invocation_id`. Receipt fragments include model identity, timing, cost, token usage, and status — enabling per-model audit within a multi-model orchestration.

### 8.5 Interaction with Existing Protocols

- **Receipt Protocol**: Adapter invocations appear as steps in the parent receipt. Receipt fragments provide detailed per-invocation breakdown.
- **Interaction Protocol**: Adapters can emit `adapter_interaction_needed` events that surface as interaction requests to the user (e.g., "model needs clarification").
- **Delegation Protocol**: When Temir AI delegates to a model via UMA, the delegation receipt includes adapter receipt fragments.

Reference implementation: `packages/protocol/src/adapter/index.ts` (TypeScript), `packages/sdk-python/temir/adapters/` (Python).

---

## 9. Cost Event Protocol

### 9.1 Purpose

The Cost Event Protocol provides **real-time cost transparency** during AI orchestration. It streams incremental cost updates to clients as models execute, enabling live budget enforcement and user-facing cost tickers.

### 9.2 Cost Event Types

| Event | Description |
| --- | --- |
| `cost_session_started` | Begins cost tracking for a run; includes budget ceiling |
| `cost_tick` | Incremental cost update from a source (model, tool, platform) |
| `cost_estimate` | Revised total estimate mid-execution |
| `cost_warning` | Budget threshold crossed (50%, 75%, 90%, 100%) |
| `cost_session_completed` | Final cost summary with per-source breakdown |

### 9.3 Cost Event Delivery

Cost events are delivered via the same SSE/WebSocket channels as run events (§4). They carry `run_id` for correlation and `source` for attribution.

### 9.4 Budget Enforcement

Budget warnings are emitted at configurable thresholds. When 100% is reached, the orchestrator MAY cancel remaining model invocations (behavior controlled by `rate_limit_strategy` in the Run Token).

### 9.5 Builder Earnings

`BuilderEarningEvent`s provide real-time earnings visibility for builders during execution, showing per-model contributions and platform fee accumulation.

Reference implementation: `packages/protocol/src/cost/index.ts` (TypeScript), `apps/api/src/modules/runs/cost-tracker.service.ts` (NestJS).

---

## Changelog

- March 2026: Added Model Adapter Protocol (§8), Cost Event Protocol (§9), updated conformance levels (§10).
- February 2026: Initial specification (v1).
