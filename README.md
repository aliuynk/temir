# Temir

**Spend limits and signed receipts for AI agents.**

Temir sits between your agents and the APIs they pay for: LLMs, MCP servers, any paid HTTP API. Every agent gets its own key, a budget and a list of tools it may call. Calls that would cross the budget are refused before they reach the provider, a 429 or 5xx fails over to a backup, and every call produces an Ed25519-signed, hash-chained receipt that anyone can verify with the issuer's public key.

![Temir dashboard](docs/screenshots/dashboard.png)

- **Hard budgets** per agent: daily, monthly and per call, checked before the request leaves against the most the call can cost, so no limit is crossed.
- **Tool allowlists for MCP**: blocked tools disappear from `tools/list`; a blocked `tools/call` comes back as a readable tool error.
- **Signed receipts**: Ed25519 over RFC 8785 canonical JSON, chained per workspace, sealed by signed checkpoints. Edited, dropped or reordered receipts fail verification. Temir stores hashes of request and response bodies, never the bodies.
- **Failover** across OpenAI-compatible providers, with model name mapping. Still one call, one receipt.
- **Live dashboard**: spend by agent by hour, budgets, a live receipt feed, a pause switch per agent.
- **Open verifier**: [`temir-receipt`](packages/receipt) (MIT) checks single receipts, whole exports and checkpoints, in the browser or on the command line.
- **Temir models** (optional, off on temir.ai): an instance can sell 15 text, image and video models on the same agent key, paid from prepaid credit, with the same budgets and receipts. temir.ai keeps it switched off until the upstreams give written permission to resell. See [docs/models.md](docs/models.md).
- **Runs on Cloudflare**: one Worker plus one SQLite Durable Object per workspace. No database, queue or container to run.

Why this and not a general AI gateway: see [docs/decision.md](docs/decision.md) (Turkish).

## Try it

```bash
pnpm install
pnpm dev            # edge worker on :8787, dashboard on :5173
```

Open http://localhost:5173 and pick **Open the live demo** to explore a simulated workspace whose receipts are really signed in your browser, or **Start free** to create a local workspace.

## Connect an agent

Create a provider and an agent in the dashboard, then change the base URL and the key. Nothing else in your code changes.

```ts
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'https://temir.example.com/p/openai', // was https://api.openai.com/v1
  apiKey: process.env.TEMIR_AGENT_KEY, // was OPENAI_API_KEY
});
```

Anthropic works the same way (`baseURL: …/p/anthropic`). MCP clients point at `https://temir.example.com/mcp/<route>` with `Authorization: Bearer <agent key>`.

An instance that sells models also answers at `/v1` (OpenAI-compatible) and `/v1/generations`, paid from the workspace's credit; temir.ai does not sell them for now: [docs/models.md](docs/models.md).

Every response carries:

| Header                       | Meaning                                  |
| ---------------------------- | ---------------------------------------- |
| `temir-receipt-id`           | The signed receipt for this call         |
| `temir-receipt-url`          | A public page that verifies it           |
| `temir-cost-usd`             | What the call cost                       |
| `temir-budget-remaining-usd` | What is left of the agent's daily budget |

A refused call never reaches the provider. LLM and HTTP routes answer `402` (budget or per-call cap) or `403` (provider, tool or paused agent) with `{"error": {"type": "temir_<reason>", "message", "receipt_id", "receipt_url"}}`. MCP tool calls get a normal JSON-RPC result with `isError: true`, so the model can explain what happened.

## How it works

```
agent ──► Worker /p/:route or /mcp/:route
             │ 1. authorize   ─► Durable Object (workspace)
             │                    key → agent → policy: paused? provider? tool? per-call cap?
             │                    day/month spend + in-flight reservations ≤ limit?
             │ 2. forward     ─► provider (fails over on 408/425/429/5xx, same route kind)
             │    stream        ◄─ usage read from the body or SSE as it passes; SHA-256 of both bodies
             │ 3. settle      ─► Durable Object: price the call, sign the receipt, chain it,
             │                    update spend and the hourly rollup, push to live dashboards
agent ◄──────┘ response + temir-* headers
```

- **Pricing**: a built-in table of current OpenAI and Anthropic token prices (`apps/edge/src/pricing.ts`, checked 2026-12-05), cache reads and writes included. MCP and HTTP routes are priced per call or per tool (`create_refund = 0.02`, `search_* = 0.001`). An unknown model is allowed and receipted as `unpriced`.
- **Budget semantics**: agents have a **hard limit** unless you switch it off. Before a model call, Temir holds the most it can cost: every input token at the dearest rate the model bills (cache writes included), plus the output limit for each choice. When the request sets no `max_tokens`, Temir sets one: the most the agent's remaining budget pays for, up to 16,384 tokens, in the field each API reads (`max_completion_tokens` on OpenAI, `max_output_tokens` on the Responses API, `max_tokens` elsewhere). A call that could cross a limit is refused before it leaves (`402 temir_budget_exceeded`, with what it could cost and what is left), a model Temir has no price for is refused (`403 temir_unpriced_model`; add it to the route's `model_prices` or give the route a flat price), a fallback route Temir cannot price is left out of the chain, and a call that answered but whose usage never arrived (a stream the client left) is charged its ceiling. With the hard limit off (`"hard_limit": false`, and on agents made before it existed), Temir reserves only the least a call can cost, so the call that crosses a limit can overshoot by its own output; a per-call cap, checked against `max_tokens`, bounds that.
- **Receipts**: see [docs/receipt-spec.md](docs/receipt-spec.md).

## Self-host in five minutes

You need a Cloudflare account. The Workers Free plan works for trying it; for production use the Workers Paid plan ($5/month plus usage).

```bash
pnpm install
cd apps/edge && npx wrangler login && cd ../..
pnpm keys                         # prints a signing key, a master key and the commands below
cd apps/edge
echo '<signing key JSON>' | npx wrangler secret put TEMIR_SIGNING_KEY
echo '<master key>'       | npx wrangler secret put TEMIR_MASTER_KEY
cd ../..
pnpm run deploy                   # builds the dashboard and deploys the worker
```

Optional variables in `apps/edge/wrangler.jsonc`:

- `PUBLIC_URL`: the URL receipts name as issuer (defaults to the request origin). Set it when you add a custom domain.
- `ALLOW_SIGNUP: "false"`: close workspace creation once you have yours.

To serve it from your own domain, see [docs/deploy.md](docs/deploy.md). `pnpm deploy:temir-ai` is the hosted temir.ai deploy; every green push to `main` runs it from GitHub Actions.

Without the two secrets Temir runs with built-in development keys and the dashboard says so. Never rely on receipts signed with the development key: its private half is in this repository.

## API

All admin endpoints take the workspace admin key: `Authorization: Bearer tma_…`.

| Method           | Path                           |                                                                    |
| ---------------- | ------------------------------ | ------------------------------------------------------------------ |
| `POST`           | `/api/workspaces`              | Create a workspace, returns the admin key once                     |
| `GET`            | `/api/v1/overview`             | Everything the dashboard shows                                     |
| `GET` `PATCH`    | `/api/v1/workspace`            | Name, alert webhook, retention                                     |
| `GET` `POST`     | `/api/v1/agents`               | List, create (returns the agent key once)                          |
| `PATCH` `DELETE` | `/api/v1/agents/:id`           | Update policy or status, archive                                   |
| `POST`           | `/api/v1/agents/:id/keys`      | Add a key                                                          |
| `DELETE`         | `/api/v1/keys/:id`             | Revoke a key                                                       |
| `GET` `POST`     | `/api/v1/routes`               | Providers                                                          |
| `PATCH` `DELETE` | `/api/v1/routes/:id`           |                                                                    |
| `GET`            | `/api/v1/receipts`             | `?agent=&route=&decision=&before=&limit=`                          |
| `GET`            | `/api/v1/receipts/:id`         | One signed receipt                                                 |
| `GET`            | `/api/v1/export`               | Every receipt, JSON Lines, in chain order                          |
| `GET`            | `/api/v1/checkpoint`           | Signed chain head                                                  |
| `GET`            | `/api/v1/live`                 | WebSocket of receipts as they are signed                           |
| `GET`            | `/api/r/:ws/:id`               | Public: one receipt, no key needed                                 |
| `GET`            | `/.well-known/temir-keys.json` | Public: signing keys (JWKS)                                        |
| any              | `/p/:route/*`                  | Proxy for OpenAI-compatible, Anthropic and HTTP routes (agent key) |
| `POST`           | `/mcp/:route`                  | Proxy for remote MCP servers over Streamable HTTP (agent key)      |
| `GET`            | `/v1/models`                   | Public: the models Temir sells, with prices                        |
| `POST`           | `/v1/chat/completions`         | Temir text models, OpenAI-compatible (agent key)                   |
| `POST` `GET`     | `/v1/generations[/:id]`        | Temir image and video models (agent key)                           |
| `GET`            | `/api/v1/billing`              | Credit balance, ledger, spend by model                             |
| `POST`           | `/api/v1/billing/checkout`     | Start a card top-up, returns the payment page                      |

## Verify receipts

```bash
curl -H "Authorization: Bearer $TEMIR_ADMIN_KEY" https://temir.example.com/api/v1/export > receipts.jsonl
curl -H "Authorization: Bearer $TEMIR_ADMIN_KEY" https://temir.example.com/api/v1/checkpoint > checkpoint.json
npx temir-receipt receipts.jsonl --checkpoint checkpoint.json
```

Or paste them into the verifier page at `/verify`. Both fetch the public key from the issuer named in the receipts.

## Costs and limits

There is no fixed infrastructure cost. The Workers Free plan carries about 30,000 metered calls a day at $0; on Workers Paid ($5 a month) usage costs about $4 per million calls plus storage. Full model, example bills and scaling limits: [docs/costs.md](docs/costs.md).

- Each call writes three Durable Object rows: the receipt, its id index and the hourly rollup. Budgets and the dashboard read the rollup, so reads stay flat as traffic grows.
- Workspaces scale out without limit; one workspace serves a few hundred metered calls a second.
- Requests for a workspace that does not exist create no storage. Sign-ups and per-workspace traffic are rate limited before they reach a Durable Object.
- If a client disconnects in the middle of a stream, the worker may not see the end of it and writes no receipt; the reservation expires after 15 minutes.
- Receipts older than the retention period (90 days by default) are deleted nightly. Export first if you need them longer. Spend totals are kept for 400 days.

## Repository

```
apps/edge        Cloudflare Worker + Durable Object: proxy, policy, pricing, receipts, admin API
apps/web         Dashboard, landing page, verifier and public receipt pages (React, Vite, Tailwind)
packages/receipt Receipt format, signing and the verifier library + CLI (MIT, zero dependencies)
docs/            Decision record, receipt format, Temir models, costs, deploying temir.ai
scripts/         Key generation, live smoke test, operator commands (pnpm ops)
```

```bash
pnpm test        # unit tests (receipt library and edge)
pnpm typecheck
pnpm e2e         # boots wrangler and mock upstreams, runs the end-to-end checks
```

The previous version of Temir (helper marketplace, Temporal, Kubernetes) is in the git history at `3832329`.

## License

MIT
