Status: Active
Owner: Platform / Architecture
Created: March 2026
Last Updated: March 2026

# Live Receipt Stream — Real-Time Cost Transparency

The Live Receipt Stream makes cost tracking a first-class, real-time experience. Instead of showing receipts after the fact, Temir streams cost events to the user as they happen — every model invocation, every token, every second of compute.

---

## 1) The Problem

Today's AI cost model is broken:

- **OpenAI**: You see your bill at the end of the month. No per-request visibility unless you build it yourself.
- **AWS/GCP**: Complex billing dashboards that lag by hours.
- **SaaS tools**: Fixed monthly subscriptions regardless of usage.

Users have no idea what they're spending until it's too late. When an orchestrator runs multiple models on your behalf, cost opacity becomes cost anxiety.

Temir solves this by making every cent visible in real-time.

## 2) Design Principles

1. **Real-time.** Cost events are streamed as they happen, not batched or delayed.
2. **Granular.** Cost is tracked per model, per resource type (tokens, compute, storage), per invocation.
3. **Projected.** The stream includes estimated future costs so users can make informed decisions before committing.
4. **Controllable.** Users can pause or cancel execution when costs exceed their comfort level.
5. **Auditable.** Every cost event is recorded and becomes part of the final signed receipt.
6. **Builder-transparent.** Builders see their earnings accumulate in real-time too.

## 3) Cost Event Protocol

### Event Types

```typescript
type CostEvent =
  | CostSessionStarted
  | CostEstimate
  | CostTick
  | CostMilestone
  | CostWarning
  | CostSessionCompleted;

interface CostSessionStarted {
  type: 'cost_session_started';
  timestamp: string;
  runId: string;
  runGroupId?: string;       // Present in multi-agent orchestrations
  estimatedTotalMinor: number;
  budgetCeilingMinor: number;
  currency: 'USD';
}

interface CostEstimate {
  type: 'cost_estimate';
  timestamp: string;
  modelId: string;
  estimatedCostMinor: number;
  confidence: 'low' | 'medium' | 'high';
  breakdown?: CostLineItem[];
}

interface CostTick {
  type: 'cost_tick';
  timestamp: string;
  source: CostSource;         // Which model/tool generated this cost
  cumulativeMinor: number;    // Total cost across all sources
  deltaMinor: number;         // Cost since last tick
  sourceMinor: number;        // Cost for this source only
  resource?: string;          // e.g., "tokens_output", "compute_seconds"
  quantity?: number;          // e.g., 150 tokens, 10 seconds
}

interface CostMilestone {
  type: 'cost_milestone';
  timestamp: string;
  source: CostSource;
  event: 'invocation_started' | 'invocation_completed' | 'invocation_failed';
  costMinor: number;          // Final cost for this invocation
  receiptFragment?: ReceiptFragment;
}

interface CostWarning {
  type: 'cost_warning';
  timestamp: string;
  warningType: 'approaching_budget' | 'exceeding_estimate' | 'high_burn_rate';
  message: string;
  currentMinor: number;
  thresholdMinor: number;
  suggestedAction?: 'continue' | 'pause' | 'cancel';
}

interface CostSessionCompleted {
  type: 'cost_session_completed';
  timestamp: string;
  runId: string;
  totalCostMinor: number;
  breakdown: CostBreakdown;
  receiptId: string;
  receiptSignature: string;
}

interface CostSource {
  modelId: string;
  modelName: string;         // Human-readable
  builderId?: string;        // Builder who published this model
  invocationId: string;
}

interface CostBreakdown {
  items: CostBreakdownItem[];
  platformFeeMinor: number;
  currency: 'USD';
}

interface CostBreakdownItem {
  modelId: string;
  modelName: string;
  builderId: string;
  builderName: string;
  costMinor: number;
  builderEarningMinor: number;
  lineItems: CostLineItem[];
}

interface CostLineItem {
  resource: string;
  quantity: number;
  unitLabel: string;         // "tokens", "seconds", "requests", "megapixels"
  unitCostMinor: number;
  totalMinor: number;
}
```

## 4) Live Receipt UI

### In-Session Cost Ticker

During an active run, users see a persistent cost overlay:

```
┌─────────────────────────────────────────────────────────────────┐
│  💰 Live Cost                               Total: $1.87        │
│  ═══════════════════════════════════════════════════════════════  │
│                                                                  │
│  ▶ ship-structural-analyzer (NavalTech)              $0.28  ✓  │
│    └ 150 tokens in, 800 tokens out                               │
│                                                                  │
│  ▶ technical-drawing-ai (CADWorks)                   $1.14  ✓  │
│    └ 3 images generated (2048x2048)                              │
│    └ 1 user adjustment (+$0.05)                                  │
│                                                                  │
│  ▶ annotation-engine (AnnotateIO)                    $0.35  ✓  │
│    └ 2 annotation layers applied                                 │
│                                                                  │
│  ─ temir-ai orchestration                            $0.10      │
│                                                                  │
│  ═══════════════════════════════════════════════════════════════  │
│  Budget remaining: $3.13 of $5.00                                │
│  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░  37% used                        │
│                                                                  │
│  [View Full Receipt]  [Download PDF]                             │
└─────────────────────────────────────────────────────────────────┘
```

### Real-Time During Execution

While a model is actively running, the ticker updates live:

```
│  ▶ technical-drawing-ai (CADWorks)           $0.76 ⟳            │
│    └ Generating cross-section 2/3...                             │
│    └ Running for 8.2s                                            │
│    └ Estimated total: $1.10-$1.20                                │
```

The `⟳` indicator shows the cost is actively accumulating. When the invocation completes, it changes to `✓` and shows the final cost.

### Budget Warnings

```
┌─────────────────────────────────────────────────────────────────┐
│  ⚠️  Budget Warning                                              │
│                                                                  │
│  You've used 80% of your budget ($4.00 of $5.00).              │
│  The next step (video-renderer) is estimated at $1.50.          │
│                                                                  │
│  [Continue Anyway]  [Skip This Step]  [Stop Execution]           │
└─────────────────────────────────────────────────────────────────┘
```

## 5) WebSocket Integration

Cost events are embedded in the existing WebSocket event stream:

### Channel Structure

```
WS /v1/runs/:runId/stream?tenantId=xxx&token=<jwt>

// Existing events:
{ "type": "status", "data": { "status": "running", ... } }
{ "type": "output_chunk", "data": { ... } }
{ "type": "interaction_requested", "data": { ... } }

// Cost events (new):
{ "type": "cost_session_started", "data": { "estimatedTotalMinor": 200, "budgetCeilingMinor": 500 } }
{ "type": "cost_estimate", "data": { "modelId": "ship-analyzer", "estimatedCostMinor": 30 } }
{ "type": "cost_tick", "data": { "cumulativeMinor": 12, "deltaMinor": 12, "source": { ... } } }
{ "type": "cost_milestone", "data": { "event": "invocation_completed", "costMinor": 28, ... } }
{ "type": "cost_warning", "data": { "warningType": "approaching_budget", ... } }
{ "type": "cost_session_completed", "data": { "totalCostMinor": 187, "receiptId": "rcpt_..." } }
```

### SSE Fallback

For SSE clients, cost events are emitted as standard SSE events:

```
event: cost_tick
data: {"cumulativeMinor":12,"deltaMinor":12,"source":{"modelId":"ship-analyzer"}}

event: cost_milestone
data: {"event":"invocation_completed","costMinor":28}
```

### Tenant-Wide Cost Stream

For dashboard-level monitoring:

```
WS /v1/cost/stream?tenantId=xxx&token=<jwt>

// Aggregated cost events across all active runs
{ "type": "tenant_cost_summary", "data": {
    "activeRuns": 3,
    "totalCostMinor": 450,
    "runningCostPerMinute": 120,
    "runs": [
      { "runId": "run_1", "costMinor": 187, "status": "running" },
      { "runId": "run_2", "costMinor": 150, "status": "running" },
      { "runId": "run_3", "costMinor": 113, "status": "awaiting_interaction" }
    ]
  }
}
```

## 6) Builder Earnings Stream

Builders can see their earnings accumulate in real-time:

```
┌─────────────────────────────────────────────────────────────────┐
│  📈 Live Earnings — technical-drawing-ai                         │
│  ═══════════════════════════════════════════════════════════════  │
│                                                                  │
│  Today:        $42.80  (+$1.14 just now)                        │
│  This week:    $287.50                                           │
│  This month:   $1,243.00                                         │
│                                                                  │
│  Active invocations: 3                                           │
│  ─────────────────────────────────────────────────────────────   │
│  Last 5 minutes:                                                 │
│  12:00:25  run_abc  $1.14  ✓  (3 images, 2048x2048)            │
│  12:00:18  run_def  $0.58  ✓  (1 image, 1024x1024)             │
│  12:00:12  run_ghi  $0.82  ⟳  (generating...)                  │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### Builder Earnings Events

```typescript
interface BuilderEarningEvent {
  type: 'builder_earning';
  timestamp: string;
  helperId: string;
  runId: string;
  earningMinor: number;
  cumulativeTodayMinor: number;
  buyerTenantId: string;     // Anonymized
  invocationDetails: {
    resource: string;
    quantity: number;
  };
}
```

## 7) Integration with Existing Receipt System

The live receipt stream is not a replacement for the existing receipt system — it's the **real-time layer on top of it**. The relationship:

```
During execution:
  Cost events → Live Receipt Stream → User sees real-time costs

After completion:
  Cost events → Aggregated → Receipt generated → Signed → Stored

Verification:
  Sum of all cost_tick events === receipt.costs.total
  Each cost_milestone maps to a receipt.steps[] entry
```

### Receipt Fragment Assembly

During execution, each adapter invocation produces a `ReceiptFragment`:

```typescript
interface ReceiptFragment {
  invocationId: string;
  modelId: string;
  helperId: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  costMinor: number;
  inputHash: string;         // SHA-256 of input (for verification)
  outputHash: string;        // SHA-256 of output (for verification)
  lineItems: CostLineItem[];
}
```

When the run completes, all fragments are assembled into the final receipt:

```typescript
async function assembleReceipt(
  runId: string,
  fragments: ReceiptFragment[],
  orchestrationCostMinor: number,
): Promise<Receipt> {
  const steps = fragments.map(f => ({
    name: f.modelId,
    system: f.helperId,
    duration_ms: f.durationMs,
    cost_minor: f.costMinor,
  }));

  const totalCost = fragments.reduce((sum, f) => sum + f.costMinor, 0) + orchestrationCostMinor;

  const royalties = computeRoyalties(fragments, totalCost);

  return {
    schema: 'temir.receipt.v1',
    run_id: runId,
    steps,
    costs: { total_minor: totalCost, currency: 'USD' },
    royalties,
    // ... other receipt fields
  };
}
```

## 8) Budget Enforcement

The live receipt stream enables real-time budget enforcement:

### Budget Check Flow

```
cost_tick arrives (cumulativeMinor: 380)
    │
    ├── Is cumulative > budget ceiling (500)?
    │   └── No → continue
    │
    ├── Is cumulative > 80% of budget?
    │   └── Yes → emit cost_warning (approaching_budget)
    │
    ├── Would next estimated step exceed budget?
    │   └── Yes → emit cost_warning + pause execution
    │             → Wait for user decision (continue/stop)
    │
    └── Update live receipt UI
```

### Hard and Soft Limits

| Limit | Behavior |
| --- | --- |
| **Soft limit** (80% of budget) | Warning emitted, execution continues |
| **Hard limit** (100% of budget) | Execution paused, user prompted |
| **Absolute limit** (budget + 10% grace) | Execution cancelled immediately |

The 10% grace period accounts for cost ticks that arrive slightly after budget exhaustion (network latency, in-flight compute).

## 9) Database Schema

```sql
CREATE TABLE app_control.cost_events (
  event_id      TEXT PRIMARY KEY,
  run_id        TEXT NOT NULL REFERENCES app_control.runs(run_id),
  tenant_id     TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  source_model  TEXT,
  source_helper TEXT,
  source_builder TEXT,
  cumulative_minor INT NOT NULL DEFAULT 0,
  delta_minor      INT NOT NULL DEFAULT 0,
  resource         TEXT,
  quantity         NUMERIC,
  metadata         JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT valid_event_type CHECK (event_type IN (
    'session_started', 'estimate', 'tick', 'milestone', 'warning', 'session_completed'
  ))
);

CREATE INDEX idx_cost_events_run ON app_control.cost_events(run_id);
CREATE INDEX idx_cost_events_tenant ON app_control.cost_events(tenant_id, created_at);
CREATE INDEX idx_cost_events_builder ON app_control.cost_events(source_builder, created_at)
  WHERE source_builder IS NOT NULL;
```

Cost events are stored for audit and reconciliation but are primarily consumed via the real-time stream. The table enables:

- Post-hoc verification that receipt totals match event sums
- Builder earnings analytics
- Tenant spend analytics
- Cost anomaly detection

## 10) Implementation Sequence

| Phase | Milestone | Description |
| --- | --- | --- |
| **Pre-req** | WebSocket channel | Bidirectional event channel (from Interaction Streams) |
| **A** | Cost event types | Define TypeScript types and Zod schemas |
| **B** | Cost tracker service | Server-side cost accumulation and event emission |
| **C** | WebSocket integration | Embed cost events in run event stream |
| **D** | Console UI: cost ticker | Real-time cost display during runs |
| **E** | Budget enforcement | Soft/hard limits with user prompts |
| **F** | Receipt fragment assembly | Link cost events to final receipt |
| **G** | Builder earnings stream | Real-time earnings for model builders |
| **H** | Tenant cost dashboard | Aggregated cost monitoring |
| **I** | Cost analytics | Historical spend analysis and projections |

## 11) Implementation Checklist

- [ ] Define cost event types in `packages/protocol/src/cost/index.ts`
- [ ] Implement `CostTracker` service in API
- [ ] Add cost events to WebSocket stream
- [ ] Add cost events to SSE stream (fallback)
- [ ] Build Console cost ticker component
- [ ] Build budget warning dialog
- [ ] Implement soft/hard budget limits in Temporal workflow
- [ ] Implement receipt fragment assembly
- [ ] Add `cost_events` table migration
- [ ] Build builder earnings stream endpoint
- [ ] Build tenant cost dashboard API
- [ ] Add cost event reconciliation (verify receipt totals match)
- [ ] Add cost anomaly detection alerts

## Related Documents

- [Temir AI Vision](./temir-ai-vision.md) — Strategic context
- [Universal Model Adapter](./universal-model-adapter.md) — Cost event source
- [Render Engine](./render-engine.md) — Cost overlay rendering
- [Billing & Credits](./billing-and-credits.md) — Ledger integration
- [Receipts](./protocol-spec.md) — Final receipt format

## Changelog

- March 2026: Initial specification.
