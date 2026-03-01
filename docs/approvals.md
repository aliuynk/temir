Status: Draft  
Owner: Platform / Product  
Created: December 2025  
Last Updated: February 2026

# Approvals (Human-in-the-Loop)

## 1) What this is

Approvals are a platform-standard way to require a human “yes” before a risky action happens.

Important constraint (Temir invariant):

- We do **not** pause a running workflow waiting for a human.
- We use a **two-step** pattern: “propose” → “approve” → “execute”.

This keeps runs atomic and receipts/billing clean. See also `docs/product-principles.md` and `docs/interactive-wizards.md`.

## 2) Simple example (deploy to production)

Goal: “Deploy this change to production.”

1. **Run A (propose)**: `deploy.propose`
   - Inputs: repo, branch, environment=prod
   - Output: a deployment plan (what will change), estimated risk/cost
   - Side effects: none

2. **Approval request is created**
   - Shows: plan summary + “Approve / Reject”
   - Appears in Console and/or Slack

3. **Run B (execute)**: `deploy.execute`
   - Requires: `approval_id` that is approved and not expired
   - Side effects: deploy happens
   - Receipt: includes proof that approval X was granted by user Y at time T

This is easy for users to understand and easy to audit later.

## 3) Where approvals appear (surfaces)

- **Console**: an “Approvals” inbox + approval detail page
- **Slack**: message with “Approve / Reject” buttons (only to allowed roles)
- **Hosted/Embed** (later): approval page tied to hosted session + tenant policy

## 4) What gets recorded (audit trail)

For trust, approvals must be recorded like financial events:

- who requested the approval (actor)
- who approved/rejected (actor)
- what was approved (a hash of the proposed action payload)
- timestamps, expiry, and decision reason (optional)

This record must be tenant-scoped and immutable once decided.

## 5) Data model (conceptual)

We will eventually want first-class tables in control DB:

`approval_requests`

- `approval_id`
- `tenant_id`
- `status` (`pending|approved|rejected|expired|cancelled`)
- `requested_by_actor_id`
- `requested_at`, `expires_at`
- `payload_hash` (hash of what will be executed)
- `summary` (safe, human-readable)
- `policy` (required roles, min approvals, etc.)

`approval_actions`

- append-only log of decisions (approve/reject), actor, timestamp, optional message

## 6) How execution is enforced

An approval is not “advisory”. It must be enforced in the run creation path:

- `Run B (execute)` must include `approval_id`.
- The API validates:
  - the approval belongs to the same tenant
  - status is approved
  - not expired
  - the `payload_hash` matches the execution request (prevents “approve A, execute B”)

If validation fails, the run is rejected before it starts.

## 7) Receipts (proof that the approval happened)

The execute run’s receipt should include a step like:

- `human_approval`: approval_id, approved_by_actor_id (redacted as needed), approved_at

The goal is that a receipt alone can answer:

“Was this action approved by the right person, before it executed?”

## 8) How this relates to MCP Gateway and “Temir as a network”

If external AI clients can call Temir tools (MCP gateway), approvals become mandatory for high-risk tools:

- The AI proposes the action (Run A).
- A human approves (Console/Slack).
- Only then can the AI execute (Run B).

This is how we scale "agent actions" into real systems without losing control.

## 9) Integration with Interaction Streams (Layer 1)

> **February 2026**: The approvals pattern is now a special case of the broader **Interaction Streams** system (Layer 1 of agent evolution).

Interaction points in the manifest can set `requires_approval: true`, which triggers the same audit guarantees as the approvals model:

- Actor attribution (who approved)
- Payload hash (what was approved)
- Immutable audit record
- Receipt step recording

This means approvals can now happen **mid-run** as interaction points, not only as separate propose/execute run pairs. The two-run pattern remains valid for complex approval workflows, but simple confirmations can use inline interaction approvals.

### When to use each pattern

| Pattern | Use Case |
| --- | --- |
| Two-run (propose → approve → execute) | Complex approvals with external review, multi-approver workflows, asynchronous review cycles |
| Inline interaction approval | Simple confirmations ("proceed with these values?"), real-time human-in-the-loop, agent steering gates |

### Contract alignment

Interaction-based approvals produce the same audit trail as standalone approvals:

- `run_interactions.requires_approval = true`
- Response recorded with `responder_type`, `responder_id`, `responded_at`
- Receipt step includes `interaction_id`, approval metadata

See `docs/interaction-streams.md` for the full interaction streams design.
See `docs/agent-interaction-protocol.md` for the architectural decision record.
