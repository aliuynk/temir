Status: Active (Evolved → see docs/agent-protocol.md)
Owner: Platform / Product  
Created: December 2025  
Last Updated: February 2026

# Sub-Runs (Dynamic Delegation)

## 1) What this is

A **sub-run** is just a normal Temir run that was started by another run.

Instead of doing everything in one giant “agent”, we let a helper **delegate** work to other helpers by starting
additional runs and linking them together.

This is how Temir can evolve from “an App Store you install” to “a network you can call”.

## 1b) Evolution: Agent Protocol (Layer 2)

> **February 2026**: This document established the foundational invariants for dynamic delegation. These invariants are fully preserved in the **Agent Protocol (Layer 2)**, which extends sub-runs with:
>
> - **Runtime discovery** within allow-lists (not just static lists)
> - **Multi-round negotiation** before committing to a sub-run
> - **Concurrent sub-agent execution** with fan-out/fan-in patterns
> - **Receipt chaining** for auditable execution trees
> - **Agent-to-agent interaction** (sub-agents responding to parent interactions)
> - **Interaction Streams (Layer 1)** for mid-run human/agent steering
>
> The authoritative design for agent-to-agent composition is now in:
> - `docs/agent-protocol.md` — full Agent Protocol specification
> - `docs/agent-interaction-protocol.md` — architectural decision record
>
> This document remains as the **invariant reference** — the rules in §3 are non-negotiable for all agent delegation.

## 2) Simple example (realistic)

Goal: “Turn an invoice PDF into a Xero draft bill and post confirmation in Slack.”

We model this as multiple runs:

1. **Run A**: `invoice.extract_fields`
   - Input: uploaded PDF
   - Output: vendor, amount, due date, line items

2. **Run B**: `xero.create_draft_bill`
   - Input: extracted fields
   - Output: xero_bill_id

3. **Run C**: `slack.post_message`
   - Input: channel + message + bill link
   - Output: message_ts

All three produce receipts. Temir can show them in the UI as one “Run Group”:

- Total cost = A + B + C
- Audit trail = receipts A/B/C

## 3) Rules (non-negotiable)

1. **Runs stay atomic**
   - A run does one unit of work and completes.
   - Sub-runs are separate runs, not “nested execution inside the same run”.

2. **Default deny delegation**
   - A run cannot start arbitrary helpers by searching the entire catalog at runtime.
   - Delegation must be restricted by allow-lists (see §5).

3. **Same tenant unless explicitly allowed**
   - In the default model, a sub-run runs under the same `tenant_id` as the parent run.
   - Cross-tenant delegation is out of scope until we have a strong permission + billing model for it.

4. **Budgets must propagate**
   - If the parent run has a $5 budget, sub-runs must not allow spending $50.
   - The platform enforces a remaining-budget calculation and hard caps.

5. **Depth limits**
   - Prevent recursion/loops by enforcing `max_depth` (e.g., 2–3).

6. **Every side effect still produces a receipt**
   - If a sub-run posts to Slack, writes to Notion, or creates a bill, it produces a signed receipt.

## 4) What users should see (no surprises)

The UI should present sub-runs as a single experience:

- “This action ran 3 steps”
- “Here is the total cost”
- “Here are the receipts per step”
- “Here is what failed and why”

Even if internally it’s 3 runs, the user shouldn’t have to mentally assemble the story.

## 5) How we keep it safe (allow-lists)

We need a clear rule for which helpers can be called as sub-runs.

Recommended approach:

- Delegation is controlled by **install policy** (tenant/admin configured), not by “whatever the model decides”.
- A tenant can allow only specific helpers (or helper categories) to be callable via delegation.

Conceptual policy shape:

```json
{
  "delegation": {
    "enabled": true,
    "max_depth": 2,
    "allowed_helpers": ["invoice.extract_fields", "xero.create_draft_bill", "slack.post_message"]
  }
}
```

## 6) Data model (conceptual)

We will eventually need explicit linking fields so this is not just “metadata magic”:

- `runs.parent_run_id` (nullable)
- `runs.run_group_id` (nullable, groups multiple runs together)
- `runs.run_depth` (int, derived)

These fields enable:

- fast UI grouping
- queryability and observability
- safe enforcement of depth/budget rules

## 7) Receipts & observability

Sub-runs must be traceable:

- Parent receipt should reference child run IDs (and ideally child receipt IDs once available).
- Run events should include `run_group_id` and `parent_run_id`.

This is required for debugging, refunds, and “trust score” / reputation.

## 8) Implementation sequencing (practical)

We should build this in safe increments:

1. **Run grouping in UI** (even before automatic delegation)
   - Let users group and view related runs (manual “next actions” already aligns with `docs/interactive-wizards.md`).

2. **Controlled sub-runs from first-party surfaces**
   - Console/Hosted/Slack orchestrate multi-run flows via explicit “next action” buttons and run-group linking.
   - This stays deterministic, reviewable, and testable without introducing a separate Apps layer.

3. **Limited “agent-driven delegation”**
   - Allow a helper to request a sub-run, but only within strict allow-lists and budgets.
   - Do not allow unbounded catalog search.
