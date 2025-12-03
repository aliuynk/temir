Status: Active  
Owner: Platform / Pricing & Policy

# Pricing & Policy — How Runs Are Priced

This document explains how pricing works end-to-end for helper runs: what builders declare in manifests, how installs configure free/trial/paid behaviour, how the control plane decides what to charge, and how this ties into runs, tokens, and the ledger.

Source of truth for schemas remains `packages/schemas/src/index.ts`. Implementation lives primarily in:

- `apps/api/src/modules/policy/policy.service.ts`
- `apps/api/src/modules/runs/runs.service.ts`
- `db/migrations/V14__install_pricing.sql`

For now, we assume **USD as the primary currency**. All pricing/floor logic expects manifest, install, and run currency to be `USD`. Multi-currency support will be a future extension.

---

## 1. Tenant Credits & Payer Model

The platform uses a **single payer model**: the tenant (project/customer) that installs and runs helpers is the entity that pays for usage. Builders never pay infra directly; they only receive revenue from runs.

- **Tenant balance (credit bucket)**  
  - Canonical ledger account: `balance:tenant:<tenant_id>` (liability; credits add funds, debits consume).  
  - Legacy alias: `receivables:tenant:<tenant_id>` is still exposed for compatibility via `app_ledger.vw_tenant_receivables_compat`.  
  - Materialized helper: `app_ledger.ledger_account_balances` holds pre-aggregated per-account totals (refresh via cron/Temporal).  
  - Inflows: successful payments via Stripe/LemonSqueezy credit this account.  
  - Outflows: each paid run debits this account by `chargedPriceMinor`.  
   - Enforcement: tenant balances are strictly **prepaid**. We do not allow negative balances. For any billable run (`chargedPriceMinor > 0`), run creation must ensure `tenant_balance >= chargedPriceMinor` or reject the run. Only truly free/trial helpers may run when balance is zero, subject to their own quotas and policy limits. Enforcement is gated behind the `TENANT_BALANCE_ENFORCEMENT_ENABLED` flag to allow phased rollout.

- **Hosting credits (platform-hosted helper infra)**  
  - Canonical ledger account: `hosting:tenant:<builder_tenant_id>` (liability; credits add prepaid hosting capacity, debits consume infra).  
  - Inflows: builder purchases "Hosting Credits" (Stripe product) → credit `hosting:tenant:<builder_tenant_id>`.  
  - Outflows: each platform-hosted run (L2/L3) debits this account by `platform_cost_minor` and credits `platform_cost_recovery`.  
  - Enforcement: `HOSTING_BALANCE_ENFORCEMENT_ENABLED=true` prevents platform-hosted runs when hosting credits are insufficient.
  - Minimum balance: `HOSTING_MIN_BALANCE_MINOR` (default $1.00) required to start L2/L3 runs.
  - Cost computation: Based on resource profile (container_small/medium/large) and actual execution duration.
  - Visibility: surfaced to builders as "Hosting credits" (separate from buyer credits and builder earnings).
  - Implementation: `HostingCreditsService` in `apps/api/src/modules/ledger/hosting-credits.service.ts`.

- **Builders as revenue recipients**  
  - Builders have **payout accounts** (e.g. `publisher:<builder_id>`, `coauthor:<id>`).  
  - They receive credits from runs via the ledger based on manifest splits and platform take.  
  - They **do not** have hosting/usage balances in v1; infra cost is covered by tenant payments and the platform’s margin.

- **Why this matters**  
  - This matches cloud and marketplace norms:
    - GCP project = billing unit; library authors don’t get GCP bills.  
    - Buyer pays; platform takes a fee; seller gets a payout.  
  - It keeps billing responsibilities clear and allows you to enforce usage limits at the tenant level.

---

## 2. Pricing Concepts

We distinguish several related but different values.

- **List price (manifest)**  
  The builder’s canonical price declaration for a helper, expressed in the manifest’s `pricing` block:
  - `per_run`: `amount_minor` per run.
  - `hybrid`: `base_minor` + `per_run_minor` (we treat `per_run_minor` as the list price component per run).
  - `credit_bucket`: `package_minor` for a pack of `credits`, optional `overage_minor` for per-run usage beyond the pack.

  At runtime we derive a **list price per run** in minor units:
  - `per_run` → `listPriceMinor = amount_minor`
  - `hybrid` → `listPriceMinor = per_run_minor`
  - `credit_bucket`:
    - If `overage_minor` is defined: `listPriceMinor = overage_minor`.
    - Else if `credits > 0`: `listPriceMinor = ceil(package_minor / credits)`.
    - Else (credits = 0): `listPriceMinor = package_minor`.

- **Resale floor (builder)**  
  `manifest.resale.min_price_minor` is the builder’s minimum allowed resale price in minor units for that helper. It prevents resellers or downstream surfaces from underpricing the helper.

- **Platform floor**  
  Platform-level minimum for platform-hosted runs, configured via:
  - `POLICY_PLATFORM_MIN_USD` (e.g., `0.10` → 10 cents).
  - We derive `platformMinMinor = round(POLICY_PLATFORM_MIN_USD * 100)`.
  - Currently applied only for `surface=hosted`. Other surfaces do not have a platform floor yet.

- **Install pricing**  
  Per-install configuration stored in `app_control.installs.install_pricing`:
  - `mode: 'free' | 'trial' | 'paid'` (default `'paid'`).
  - `paid_price_minor?`: optional per-install override for paid price.
  - `currency`: ISO code (currently expected to be `USD`).
  - `trial` block with:
    - `runs_limit?` (max number of trial runs),
    - `credits_limit_minor?` (max total list-price credits in minor units),
    - `until?` (ISO timestamp; trials only valid until this date/time).

- **Trial usage counters**  
  Per install, tracked in the DB:
  - `trial_runs_used`: number of trial runs consumed.
  - `trial_credits_used_minor`: sum of list-price minor units consumed under trial.

- **Charged price (run)**  
  The actual amount we will bill for a specific run:
  - `chargedPriceMinor` (minor units, typically cents),
  - 0 for free or trial runs where zero is allowed,
  - ≥ an enforced minimum for paid runs.

- **Requested price (client)**  
  The price provided by the caller in `CreateRunDto.priceMinor`. We treat this as an optional **assertion**:
  - If `priceMinor > 0`, we require `priceMinor >= chargedPriceMinor` and reject requests below our computed price.
  - If `priceMinor === 0`, we treat it as “no opinion” and rely entirely on policy to decide the price.

  This allows first-party surfaces (Console, Hosted, Slack) to pass `0` and let the control plane own pricing, while third-party clients can assert a minimum price if they need to.

---

## 3. Pricing Modes — Free, Trial, Paid

Pricing modes are configured per install via `install_pricing.mode` and interpreted by `PolicyService.computeRunPricing`.

### 2.1 Paid Mode (`mode = 'paid'`)

This is the default when `install_pricing` is empty or invalid.

Inputs:

- Surface: one of `'hosted' | 'embed' | 'api' | 'slack' | 'console'` (normalized in `RunsService`).
- Manifest pricing: `HelperManifest['pricing']`.
- Resale floor: `resaleMinMinor` derived from manifest or payload override.
- Install pricing: `mode = 'paid'`, optional `paid_price_minor`.

Steps:

1. Compute `listPriceMinor` from the manifest pricing model.
2. Compute `platformMinMinor`:
   - If `surface === 'hosted'`: `platformMinMinor = max(platformMinMinor, 0)` from `POLICY_PLATFORM_MIN_USD`.
   - Else: `platformMinMinor = 0` (no platform floor yet).
3. Compute `enforcedMinMinor = max(resaleMinMinor ?? 0, platformMinMinor)`.
4. Compute the charged price:
   - Start from `paid_price_minor` (if provided) or `listPriceMinor`.
   - Clamp to `max(basePrice, enforcedMinMinor)`.

Result:

- `mode: 'paid'`
- `chargedPriceMinor >= enforcedMinMinor`
- `trialApplied: false` and no changes to trial counters.

### 2.2 Free Mode (`mode = 'free'`)

An install configured as free behaves differently depending on the surface.

- Non-hosted surfaces (`api`, `slack`, `embed`, `console`):
  - If allowed, we charge `0` regardless of list price or resale floor.
  - This is suitable for internal or customer-sponsored helpers where the builder is absorbing all infra cost.

- Hosted surface (`hosted`):
  - If `POLICY_ALLOW_ZERO_PLATFORM_HOSTED === 'false'`:
    - Free is **not** allowed; we fall back to the Paid mode calculation instead.
  - If `POLICY_ALLOW_ZERO_PLATFORM_HOSTED === 'true'`:
    - We allow `chargedPriceMinor = 0`.

Result:

- If free is allowed for the surface:
  - `mode: 'free'`, `chargedPriceMinor = 0`.
- If not allowed (e.g., hosted with zero disallowed):
  - `mode: 'paid'` with normal floors applied.

Trial counters are unaffected in free mode.

### 2.3 Trial Mode (`mode = 'trial'`)

Trials provide a limited free quota (by run count, total credits, and/or time) before falling back to paid pricing.

Configuration (`install_pricing.trial`):

- `runs_limit?`: maximum number of trial runs.
- `credits_limit_minor?`: maximum total of list-price minor units across trial runs.
- `until?`: time window end; only runs before this timestamp can use trial.

Runtime inputs:

- `trialUsage`: `{ runsUsed, creditsUsedMinor }` from the install’s counters.
- `now`: the current time (optionally overridable for tests).

Eligibility:

- `withinRuns` – if `runs_limit` is set: `runsUsed < runs_limit`; otherwise true.
- `withinCredits` – if `credits_limit_minor` is set: `creditsUsedMinor + listPriceMinor <= credits_limit_minor`; otherwise true.
- `withinTime` – if `until` is set: `now <= until`; otherwise true.
- `zeroAllowed` – free trial must be allowed for the surface:
  - Hosted: allowed only if `POLICY_ALLOW_ZERO_PLATFORM_HOSTED === 'true'`.
  - Other surfaces: allowed by default.

A trial is applied only when **all** of the above are true.

Result when eligible:

- `mode: 'trial'`
- `chargedPriceMinor = 0`
- `trialApplied = true`
- `trialDeltas`:
  - `runsDelta = 1` if `withinRuns`,
  - `creditsDeltaMinor = listPriceMinor` if `withinCredits`.

Result when not eligible:

- Fall back to Paid mode:
  - `mode: 'paid'`
  - `chargedPriceMinor` obeys floors.
  - `trialApplied = false`, `trialDeltas = {0, 0}`.

---

## 3. Run Creation Flow (Pricing Perspective)

This describes how `RunsService.createRun` ties everything together.

1. **Resolve install and helper**
   - Load `install` and verify `install.helper_id === dto.helperId`.
   - Load `helperVersion` (manifest).
   - Resolve `surface` from `dto.surface ?? install.surface`.
   - Normalize surface for policy (`console → api`).

2. **Resolve resale floor**
   - `manifestResaleMinMinor = helperVersion.manifest.resale?.min_price_minor ?? null`.
   - `payloadResaleMinMinor = dto.resale?.minPriceMinor ?? null`.
   - `resaleMinMinor = payloadResaleMinMinor ?? manifestResaleMinMinor ?? undefined`.

3. **Load and validate install pricing**
   - Parse `install.install_pricing` via `InstallPricingSchema.safeParse`.
   - On validation failure:
     - Log a warning and fall back to `{ mode: 'paid', currency: 'USD' }`.

4. **Compute pricing decision**
   - Call `policy.computeRunPricing` with:
     - `surface`, `manifestPricing`, `resaleMinMinor`, `installPricing`,
     - `trialUsage` from `trial_runs_used` and `trial_credits_used_minor`.
   - Result contains:
     - `mode`, `chargedPriceMinor`, `listPriceMinor`, `enforcedMinMinor`,
     - `trialApplied`, `trialDeltas`.

5. **Caller assertion vs. enforced price**
   - Interpret `dto.priceMinor` as:
     - If `priceMinor > 0`: an assertion that must be **≥ chargedPriceMinor**.
     - If `priceMinor === 0`: “no opinion”; we ignore it for floor enforcement.
   - Enforcement:
     - If `priceMinor > 0 && priceMinor < chargedPriceMinor`:
       - Reject with `BadRequestException` (“Price floor violation”).

6. **Currency consistency**
   - Resolve:
     - `manifestCurrency = helperVersion.manifest.pricing.currency ?? 'USD'`.
     - `installCurrency = installPricing.currency ?? manifestCurrency`.
     - `runCurrency = (dto.currency ?? installCurrency).toUpperCase()`.
   - Enforce:
     - If `manifestCurrency`, `installCurrency`, and `runCurrency` do not all match (case-insensitive), reject with `BadRequestException` (“Currency mismatch”).
   - Today we expect all to be `USD`; this guard makes any drift explicit and fail-fast.

7. **Persist run and update trial usage (transactional)**
   - Generate `runId`.
   - Build `policySnapshot` containing:
     - `enforcedMinMinor`, `requestedPriceMinor`, manifest/payload resale floors.
     - `pricing` (mode, list, charged, enforced, trialApplied).
     - `installPricing` snapshot.
   - Mint a Run Token via `RunTokenService.mintToken` with:
     - `priceMinor = chargedPriceMinor`,
     - plus normal contextual claims (tenant, helper, install, surface, budgets, etc.).
   - Inside a DB transaction:
     - If `trialApplied`, call `InstallsRepository.incrementTrialUsage` with:
       - `runsDelta` and `creditsDeltaMinor` from `trialDeltas`.
     - Insert the run row with:
       - `priceMinor = chargedPriceMinor`,
       - `currency = runCurrency`,
       - `policy_snapshot` as above.
     - Append a `Pending` run event.

8. **Dispatch workflow**
   - Call `TemporalClient.startRunWorkflow` with:
     - `priceMinor = chargedPriceMinor` (normalized to match the run + token),
     - `runToken` (signed JWT),
     - plus all normal execution context and inputs.

From this point on, all components (run record, Run Token, workflow metadata) agree on the same `chargedPriceMinor` for the run.

---

## 5. Ledger and Receipts (Current and Planned)

Today:

- On a successful run, `RunsService.transitionStatus` calls `recordLedger(run)`:
  - `buildRunLedgerEntries` uses `run.priceMinor` and the manifest to:
    - Debit `balance:tenant:<id>` (liability; prepaid balance) by `chargedPriceMinor` (legacy alias: `receivables:tenant:<id>` is still exposed via `vw_tenant_receivables_compat`).
    - Credit:
      - `platform_revenue` by `platform_take_minor` (based on manifest `platform_take_pct`),
      - `publisher:<helper_owner>` and dependency accounts by their royalty shares.
  - If `platform_cost_minor > 0` (platform-hosted runs), we also:
    - Debit `hosting:tenant:<builder_tenant>` by `platform_cost_minor`
    - Credit `platform_cost_recovery` by the same amount.
- Receipts:
  - Currently store the run’s charged amount (`run_minor`) and detailed steps.
  - Future work (aligned with our design):
    - Include `list_price_minor`, `charged_price_minor`, and `pricing_mode` in the receipt JSON for full transparency.
    - Optionally include an internal-only `platform_cost_minor` for cost analysis.

Nothing in the ledger currently depends on the install pricing mode; it only sees the final charged price and the manifest splits. This separation keeps pricing policy orthogonal to financial posting logic.

---

## 5. Surfaces and Free/Trial Behaviour

Today’s rules per surface:

- **Hosted**
  - Paid: obeys both resale floor and platform floor (`POLICY_PLATFORM_MIN_USD`).
  - Free/trial:
    - Requires `POLICY_ALLOW_ZERO_PLATFORM_HOSTED=true` to allow `chargedPriceMinor = 0`.
    - Otherwise falls back to paid pricing.

- **API, Slack, Embed, Console**
  - No platform floor; only resale floor applies for paid runs.
  - Free/trial:
    - Allowed as long as install mode and trial limits allow it.
    - Hosted-specific zero restrictions do not apply.

Note: Slack currently calls `RunsService.createRun` with `priceMinor=0` and lets the policy engine decide pricing. When Slack is enabled and install pricing is configured, Slack runs will automatically obey free/trial/paid modes and floors, same as other surfaces.

---

## 6. Currency and Future Multi-Currency Support

At this stage:

- We expect **all** pricing to be denominated in `USD`.
- Manifest `pricing.currency`, install `install_pricing.currency`, and run `currency` must all match:
  - If any differ, run creation fails with a clear currency mismatch error.
- Floors and comparisons are done in minor units (cents) with **no conversion**.

Future plan for multi-currency (high level):

- Introduce a currency conversion layer in the policy service:
  - Normalize manifest, install, and run amounts into an internal “ledger currency”.
  - Use FX rates with clear sourcing (e.g., daily rates) and versioning.
- Extend receipts and ledger entries to carry both transaction currency and ledger currency where needed.
- Until that work is done, we intentionally constrain the system to USD to avoid hidden inconsistencies.

---

## 7. Design Rationale and Next Steps

Key properties of this design:

- **Single source of truth for pricing decisions** via `PolicyService.computeRunPricing`.
- **Auditability** through `policy_snapshot` on runs and (planned) richer receipt payloads.
- **Flexibility** to:
  - Add hosting credits later (by introducing `platform_cost_minor` and a hosting wallet) without redoing core pricing logic.
  - Adjust floors and trial policies centrally without touching callers.
- **Safety**:
  - Caller price assertions are optional and cannot undercut enforced pricing.
  - Currency mismatches are detected and rejected early.
  - Trial usage is updated transactionally with run creation.

## Related Documentation

- **[Billing & Credits](./billing-and-credits.md)** — Complete billing system documentation including:
  - Credits top-up flow with Stripe Checkout
  - Builder earnings dashboard and Connect onboarding
  - Install pricing configuration UI (`PricingConfigDialog`)
  - React Query hooks for billing data

---

## Implementation Status

✅ **Completed:**
- Install pricing configuration exposed in Builder Console UI (`/console/settings/installs`)
- `PricingConfigDialog` for configuring free/trial/paid modes
- Trial usage tracking and reset functionality
- Credits top-up flow with bonus credits
- **Hosting credits system** (`HostingCreditsService`) with balance tracking and enforcement
- **Platform cost computation** based on resource profiles and execution duration
- **Database schema** for execution metadata, host registry, and job tracking (`V20__native_execution.sql`)
- **Host Controller Service** for K8s job orchestration
- **Dispatch Router** for multi-level execution routing (L1/L2/L3)

**Next recommended steps:**
- Connect Host Controller to actual Kubernetes cluster (currently dry-run mode)
- Add Stripe product for hosting credits top-up
- Extend receipts with explicit pricing details (list vs charged price, pricing mode)
- Multi-currency support

This will take the current solid policy implementation and make it fully transparent and controllable for builders, buyers, and the platform team.
