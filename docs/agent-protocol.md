Status: Active
Owner: Platform / Architecture
Created: February 2026
Last Updated: February 2026

# Agent Protocol (Layer 2)

The Agent Protocol enables **dynamic, runtime composition** between helpers. A running agent can discover, negotiate with, and invoke other helpers as sub-agents — creating execution trees with cascading trust, budgets, and receipts.

This document supersedes and extends the original [Sub-Runs (Dynamic Delegation)](./sub-runs.md) design with full agent-to-agent communication primitives.

---

## 1) From Sub-Runs to Agent Protocol

The original sub-runs design established important invariants:

- Runs stay atomic (each sub-run is an independent unit of work)
- Default-deny delegation (allow-lists, not open discovery)
- Budgets propagate (hard caps prevent runaway spending)
- Depth limits (prevent infinite recursion)
- Every side effect produces a receipt

The Agent Protocol preserves all of these invariants while adding:

- **Runtime discovery** within allow-lists (not just static lists)
- **Multi-round negotiation** before committing to a sub-run
- **Concurrent sub-agent execution** with fan-out/fan-in patterns
- **Receipt chaining** for auditable execution trees
- **Agent-to-agent interaction** (sub-agents can respond to parent interactions)

## 2) Manifest Declaration

```json
{
  "schema": "temir.manifest.v1",
  "name": "financial-report-generator",
  "agent": {
    "agentic": true,
    "delegation": {
      "enabled": true,
      "max_depth": 2,
      "allowed_helpers": [
        "invoice-extractor",
        "xero-bill-creator",
        "slack-notifier"
      ],
      "allowed_categories": ["accounting", "notification"],
      "runtime_discovery": false,
      "budget_strategy": "proportional",
      "per_agent_budget_minor": null
    },
    "callable": true,
    "tools": [
      { "name": "pdf_parser", "category": "extraction" },
      { "name": "llm_reasoning", "category": "ai" }
    ],
    "protocols": ["structured", "negotiation"],
    "max_interaction_rounds": 5,
    "max_concurrent_sub_agents": 3
  }
}
```

### Delegation Policies

| Field | Description |
| --- | --- |
| `enabled` | Master switch for delegation |
| `max_depth` | Maximum nesting depth (prevents infinite recursion) |
| `allowed_helpers` | Explicit allow-list of invocable helper IDs |
| `allowed_categories` | Category-based allow-list for broader delegation |
| `runtime_discovery` | Whether the agent can query the catalog at runtime (within allow-lists) |
| `budget_strategy` | How budget is allocated to sub-agents |

### Budget Strategies

| Strategy | Description |
| --- | --- |
| `proportional` | Each sub-agent gets a proportional share of the remaining parent budget |
| `fixed_ceiling` | Each sub-agent gets at most `per_agent_budget_minor` |
| `unlimited` | Sub-agents share the parent's full remaining budget (use with caution) |

## 3) Runtime Flow

### Simple Delegation (Sequential)

```
┌───────────────────────────────────────────────────────────────────────┐
│  Root Run: financial-report-generator (run_group_id: grp_001)        │
│  Budget: $5.00 | Depth: 0                                           │
│                                                                       │
│  1. Parse uploaded PDFs                                              │
│     │                                                                │
│  2. Delegate: invoice-extractor                                      │
│     ├──► SubAgentRequest { budget: $1.00, depth: 1 }                │
│     ├──► Child Run: run_child_1 (depth: 1)                          │
│     │    ├── Extract fields from PDF                                 │
│     │    └── Return: { vendor, amount, line_items }                  │
│     └──► SubAgentResult { status: succeeded, cost: $0.30 }          │
│     Remaining budget: $4.70                                          │
│                                                                       │
│  3. Delegate: xero-bill-creator                                      │
│     ├──► SubAgentRequest { budget: $1.50, depth: 1 }                │
│     ├──► Child Run: run_child_2 (depth: 1)                          │
│     │    ├── Create draft bill in Xero                               │
│     │    └── Return: { xero_bill_id }                                │
│     └──► SubAgentResult { status: succeeded, cost: $0.50 }          │
│     Remaining budget: $4.20                                          │
│                                                                       │
│  4. Delegate: slack-notifier                                         │
│     ├──► SubAgentRequest { budget: $0.20, depth: 1 }                │
│     ├──► Child Run: run_child_3 (depth: 1)                          │
│     │    └── Post confirmation to #finance                           │
│     └──► SubAgentResult { status: succeeded, cost: $0.10 }          │
│                                                                       │
│  5. Return aggregated result                                         │
│     Total cost: $0.90 + parent cost                                  │
│                                                                       │
│  Receipt Chain:                                                       │
│  ├── Receipt (root): run_root    → $0.50 (parent processing)        │
│  ├── Receipt (child): run_child_1 → $0.30 (extraction)              │
│  ├── Receipt (child): run_child_2 → $0.50 (bill creation)           │
│  └── Receipt (child): run_child_3 → $0.10 (notification)            │
│  Total: $1.40                                                        │
└───────────────────────────────────────────────────────────────────────┘
```

### Fan-Out (Concurrent)

```
Root Run
├──► Sub-agent A (concurrent) ─────────────────┐
├──► Sub-agent B (concurrent) ──────────────┐   │
├──► Sub-agent C (concurrent) ───────────┐  │   │
│                                         │  │   │
│    ◀── Results collected ──────────────┴──┴───┘
│
├── Aggregate results
└── Return combined output
```

The workflow uses `Promise.all`-style fan-out with per-agent budget ceilings, then aggregates results.

### Negotiation Protocol

When both agents support the `negotiation` protocol:

```
Parent Agent                              Target Helper
    │                                          │
    ├──► propose { inputs, budget: $2.00 } ──►│
    │                                          │
    │◄── counter { budget: $3.00,          ◄──┤
    │     quality: "high-accuracy" }           │
    │                                          │
    ├──► accept { budget: $2.50 }          ──►│
    │                                          │
    │    [Sub-run starts with agreed terms]    │
    │                                          │
```

Negotiation is bounded by `max_rounds` (default 3) and has a timeout. If negotiation fails, the parent can try another helper or fail gracefully.

## 4) Temporal Implementation

Sub-agent invocation is implemented as **child workflows** in Temporal:

```typescript
// Inside the parent workflow
async function invokeSubAgent(
  parentInput: AgentRunWorkflowInput,
  request: SubAgentRequest,
): Promise<SubAgentResult> {
  // Validate against delegation policy
  validateDelegationPolicy(parentInput, request);

  // Budget check
  if (request.budget_ceiling_minor > remainingBudget) {
    return { status: 'budget_exceeded', ... };
  }

  // Mint scoped child token (via activity)
  const childToken = await activities.mintChildRunToken({
    parentRunId: parentInput.runId,
    parentToken: parentInput.runToken,
    targetHelperId: request.target_helper_id,
    budgetCeilingMinor: request.budget_ceiling_minor,
  });

  // Start child workflow
  const childResult = await executeChild('runOrchestratorWorkflow', {
    args: [{
      ...childInput,
      parentRunId: parentInput.runId,
      runGroupId: parentInput.runGroupId,
      runDepth: parentInput.runDepth + 1,
      maxDelegationDepth: parentInput.maxDelegationDepth,
      remainingBudgetMinor: request.budget_ceiling_minor,
      runToken: childToken,
    }],
    workflowId: childRunId,
    taskQueue: RUNS_TASK_QUEUE,
  });

  // Deduct from remaining budget
  remainingBudget -= childResult.totalCostMinor ?? 0;

  return mapToSubAgentResult(childResult);
}
```

## 5) Run Token Scoping

Child run tokens are **derived** from the parent token with additional restrictions:

```typescript
interface ChildRunTokenClaims extends RunTokenClaims {
  parent_run_id: string;
  run_group_id: string;
  depth: number;
  max_depth: number;
  // Budget is capped at min(parent remaining, per_agent_ceiling)
  max_budget_minor: number;
  // Domain and connector access inherited from parent, not expanded
  allow_domains: string[];
  allow_connectors: string[];
}
```

A child token can never have more permissions than its parent.

## 6) Receipt Chaining

Every run in an execution tree produces an independent receipt. The root receipt includes a `delegation` section linking to child receipts:

```json
{
  "schema": "temir.receipt.v1",
  "run_id": "run_root",
  "delegation": {
    "run_group_id": "grp_001",
    "children": [
      {
        "run_id": "run_child_1",
        "helper_id": "invoice-extractor",
        "receipt_id": "rcpt_child_1",
        "cost_minor": 30,
        "duration_ms": 2300,
        "status": "succeeded"
      },
      {
        "run_id": "run_child_2",
        "helper_id": "xero-bill-creator",
        "receipt_id": "rcpt_child_2",
        "cost_minor": 50,
        "duration_ms": 1200,
        "status": "succeeded"
      }
    ],
    "total_delegation_cost_minor": 80,
    "depth": 0,
    "max_depth_reached": 1
  }
}
```

## 7) API Endpoints

### Get Run Group (Execution Tree)

```
GET /v1/run-groups/:runGroupId?tenantId=xxx
Authorization: Bearer <token>

Response:
{
  "runGroupId": "grp_001",
  "rootRunId": "run_root",
  "status": "succeeded",
  "totalCostMinor": 140,
  "totalDurationMs": 8500,
  "runs": [
    { "runId": "run_root", "helperId": "financial-report-generator", "depth": 0, "status": "succeeded", "costMinor": 60 },
    { "runId": "run_child_1", "helperId": "invoice-extractor", "depth": 1, "parentRunId": "run_root", "status": "succeeded", "costMinor": 30 },
    { "runId": "run_child_2", "helperId": "xero-bill-creator", "depth": 1, "parentRunId": "run_root", "status": "succeeded", "costMinor": 50 }
  ]
}
```

### Agent Discovery (Runtime)

```
GET /v1/agents/discover?category=accounting&budget_max_minor=200&tenantId=xxx
Authorization: Bearer <run-token>

Response:
{
  "helpers": [
    {
      "helperId": "xero-bill-creator",
      "version": "1.2.0",
      "callable": true,
      "protocols": ["structured"],
      "estimatedCostMinor": 50,
      "qualityScore": 0.94
    }
  ]
}
```

## 8) Database Schema Additions

```sql
ALTER TABLE app_control.runs
  ADD COLUMN parent_run_id TEXT REFERENCES app_control.runs(run_id),
  ADD COLUMN run_group_id  TEXT,
  ADD COLUMN run_depth     INT NOT NULL DEFAULT 0;

CREATE INDEX idx_runs_run_group ON app_control.runs(run_group_id) WHERE run_group_id IS NOT NULL;
CREATE INDEX idx_runs_parent    ON app_control.runs(parent_run_id) WHERE parent_run_id IS NOT NULL;

CREATE TABLE app_control.agent_negotiations (
  negotiation_id TEXT PRIMARY KEY,
  parent_run_id  TEXT NOT NULL REFERENCES app_control.runs(run_id),
  target_helper_id TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'proposing',
  rounds         INT NOT NULL DEFAULT 0,
  terms          JSONB,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at    TIMESTAMPTZ,
  
  CONSTRAINT valid_negotiation_status CHECK (
    status IN ('proposing', 'countering', 'accepted', 'rejected', 'timed_out')
  )
);
```

## 9) Ledger Impact

Sub-agent runs produce independent ledger postings. The parent run's receipt includes a `delegation_cost_minor` field:

```
Parent Run Ledger:
  Dr balance:tenant:buyer      -$1.40  (total including delegation)
  Cr publisher:root_builder    +$0.48  (root builder's share)
  Cr publisher:child_1_builder +$0.24  (child 1 builder's share)
  Cr publisher:child_2_builder +$0.40  (child 2 builder's share)
  Cr platform_revenue          +$0.28  (platform take across all)
```

Alternatively, each sub-agent run can post its own ledger entries independently, and the parent aggregates the total. The choice depends on whether the buyer sees one charge or multiple — this is configurable via the `pricing` model.

## 10) Safety Mechanisms

| Mechanism | Description |
| --- | --- |
| **Allow-list enforcement** | Sub-agent targets validated against manifest `delegation.allowed_helpers` AND tenant policy |
| **Budget cascade** | Remaining budget decremented after each sub-agent; hard failure on exceed |
| **Depth limit** | `runDepth >= maxDelegationDepth` → reject delegation request |
| **Token scoping** | Child tokens inherit parent restrictions, never expand them |
| **Timeout propagation** | Child run timeout ≤ parent remaining timeout |
| **Circuit breaker** | If N sub-agents fail consecutively, parent can abort early |
| **Audit trail** | Every delegation recorded as run event with full context |

## 11) Implementation Checklist

- [ ] Add `AgentCapabilitiesSchema` to manifest (✅ schema added)
- [ ] Add sub-agent Temporal signals (✅ signals added)
- [ ] Add `parent_run_id`, `run_group_id`, `run_depth` to runs table
- [ ] Implement child workflow spawning in `runOrchestratorWorkflow`
- [ ] Implement child run token minting (scoped from parent)
- [ ] Implement budget tracking and propagation
- [ ] Add delegation policy validation
- [ ] Add receipt chaining (delegation section in receipt)
- [ ] Add run group API endpoint
- [ ] Add agent discovery endpoint (within allow-lists)
- [ ] Add negotiation protocol (for agents supporting it)
- [ ] Console UI: execution tree visualization
- [ ] Ledger: delegation cost aggregation

## Changelog

- February 2026: Initial design. Supersedes and extends `docs/sub-runs.md`.
