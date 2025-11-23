# Roadmap

Status: Active
Owner: Platform

This document captures the current platform roadmap derived from the product spec and codebase state. It is deliberately high‑level and focused on significant capabilities rather than individual tickets.

## 1. Control Plane & Catalog

- Extend catalog APIs beyond basic list/detail to support search, filtering, and ranking by quality score, refunds, and usage.
- Implement identity and RBAC for tenants, builders, and host operators; persist organization‑level policies instead of relying on env/config only.
- Build install flows for priority surfaces (Console, Slack, API, Notion) including budgets, secrets, and policy constraints; add Notion/Hosted/Embed later as Phase‑2 surfaces.

## 2. Run Orchestration & Surfaces (Near‑Term Focus)

- Harden Console Runner as the primary builder surface: reliable runs, rich events/receipts, and usable run history.
- Complete Slack integration as the first external surface, reusing the same run/receipt/ledger pipeline as Console.
- Implement cancellation and refund flows in the run lifecycle, including status transitions and UI affordances in Console and Slack.
- Add streaming updates for runs (SSE/WebSocket) to complement the current polling model used by the web run engine.

## 3. Receipts, Ledger, and Payments

- Finish the receipt pipeline end‑to‑end: signed JSON receipts, durable storage, PDF rendering, and robust retrieval APIs.
- Extend ledger postings to cover platform take, royalties per part/helper, and payout scheduling with idempotent reversals.
- Integrate a payments provider (e.g., Stripe) for checkout, webhooks, and reconciliation against ledger entries and receipts.

## 4. Hosted Apps, Embed, and Resale (Phase 2 / Long‑Term)

- Generalize hosted apps to support full white‑label configuration: branding, themes, domains, and pricing per helper install. This is a Phase‑2 investment once Console + Slack are stable.
- Align the embed widget contract with hosted apps (subdomain/install based) and harden cross‑origin communication and security.
- Implement resale/white‑label policy enforcement, including minimum resale pricing and quotas for free runs.

## 5. Helper Sources & Tool Proxies

- Ship Level‑1 support for External HTTP and Hugging Face helpers, including builder UX, invocation semantics, and receipts mapping.
- Harden tool proxies with strict domain allow‑lists driven by manifest and run token claims.
- Introduce additional host levels and attestation paths while keeping receipts and run tokens consistent across hosts.

## 6. Security, Guardrails, and Compliance

- Enforce data‑class–aware guardrails in run tokens and host agent execution, including redaction and egress controls.
- Implement acceptance tests, canary rollouts, and quality scoring pipelines tied to refunds, quarantines, and ranking.
- Prepare for auditability: traceable run history, deterministic ledger behavior, and verifiable receipt signatures across environments.

## 7. Observability, Ops, and Developer Experience

- Standardize metrics, tracing, and logs across API, Temporal, host agent, proxies, and web, using OpenTelemetry and structured logging.
- Strengthen CI/CD with schema verification, test enforcement, and artifact publishing for all core services.
- Improve local and staging environments so engineers can reliably exercise complete vertical slices (including Slack, receipts, and ledger).
