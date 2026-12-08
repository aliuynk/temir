# What Temir costs to run

Temir has no servers, no database cluster, no queue and no workflow engine. It is one Cloudflare Worker, one SQLite-backed Durable Object per workspace, and a static dashboard. There is nothing to pay for while nobody uses it.

Prices below are Cloudflare's published prices, checked on 2026-12-06:
[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/),
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).

## Fixed cost

| Plan                | Fixed cost          | When to use it                                     |
| ------------------- | ------------------- | -------------------------------------------------- |
| Workers Free        | $0                  | Landing page, demo, verifier, beta users           |
| Workers Paid        | $5 a month          | From the first paying customer                     |
| Domain (`temir.ai`) | Registry price only | Cloudflare Registrar sells at cost, with no markup |

The landing page, dashboard, demo and verifier are static files. Cloudflare serves static asset requests free and without limit on every plan, and the demo and verifier run entirely in the browser, so marketing traffic costs nothing.

On the Free plan, going over a daily limit makes the operations of that type fail until the limits reset at 00:00 UTC. Nothing is billed, but calls stop. That is why production should move to Workers Paid before a customer depends on it.

## What one call uses

| Per metered call        | LLM or HTTP call                                                        | MCP tool call                  | Refused call (budget, policy) |
| ----------------------- | ----------------------------------------------------------------------- | ------------------------------ | ----------------------------- |
| Worker requests         | 1                                                                       | 1                              | 1                             |
| Durable Object requests | 2 (authorize, settle)                                                   | 3 (resolve, authorize, settle) | 1 (2 for MCP)                 |
| SQLite rows written     | 3                                                                       | 3                              | 3                             |
| Storage                 | about 1.5 KB per receipt, for the retention period (90 days by default) |                                |                               |

The three rows are the receipt, its id index (for public receipt links) and the hourly rollup. Earlier versions wrote six: a second receipt index, a daily spend table and a "last used" timestamp on every call. Budgets now come from the hourly rollup and are kept in memory, and "last used" is written at most once a minute per key.

MCP handshake and tool listing pass through with one Durable Object request and write nothing.

Temir models (see [models.md](models.md)) write the same three rows per text call: the credit balance is computed from the hourly rollup, so billing adds no row. An image generation adds one row and a video two (created, finished). A credit top-up writes three rows, once per payment (one more for the checkout that holds its place under the workspace's limit). While a workspace has a video job running, a 30-second alarm checks on it in case fal's webhook never arrives; it stops when nothing is running.

The hourly money check (a cron trigger; the free plan has five) reads each workspace that holds credit and writes one row: 24 Worker invocations a day, plus one Durable Object request per such workspace per hour. Its reads touch only the rollup rows of Temir-sold calls, through a partial index that adds no write to a call. The sales switches are read from the Platform object at most once a minute per Worker isolate.

## Temir models: margin

Temir buys each call from the upstream at list price and charges list price plus 20%. Out of that 20%, per dollar of credit sold:

| Item                                     | Cost                                           |
| ---------------------------------------- | ---------------------------------------------- |
| Dodo Payments (merchant of record)       | 4% + $0.40 per payment, +1.5% for non-US cards |
| OpenRouter credit purchase (text models) | 5.5%, at least $0.80 per purchase              |
| fal (image and video models)             | no purchase fee; credits expire after a year   |

On a $25 top-up spent on text models that leaves roughly 5 to 7% of the top-up as margin, more on image and video. Larger top-ups keep more, because the $0.40 is fixed; a $10 top-up with a non-US card keeps only 2 to 3%. Payouts from Dodo cost $5 below $1,000 (free above) or $25 by SWIFT. A refund costs $1 and a chargeback $30, which is why new workspaces have a top-up limit (see [models.md](models.md)). Prices change: check them before relying on these numbers.

## Free plan capacity

| Daily free limit                   | Calls it covers                                |
| ---------------------------------- | ---------------------------------------------- |
| 100,000 rows written               | about 33,000 calls                             |
| 100,000 Durable Object requests    | 50,000 calls (33,000 MCP tool calls)           |
| 100,000 Worker requests            | 100,000 calls                                  |
| 13,000 GB-s of Durable Object time | one workspace busy all day, with room to spare |
| 5 GB stored (total)                | about 3 million receipts                       |

So the Free plan carries roughly **30,000 metered calls a day, about 900,000 a month**, at no cost.

## Paid plan

The $5 a month includes 10 million Worker requests, 1 million Durable Object requests, 50 million rows written, 25 billion rows read, 400,000 GB-s of Durable Object time and 5 GB of storage. Beyond that:

| Item                    | Price                    | Per million calls                                      |
| ----------------------- | ------------------------ | ------------------------------------------------------ |
| Worker requests         | $0.30 per million        | $0.30                                                  |
| Durable Object requests | $0.15 per million        | $0.30 ($0.45 for MCP)                                  |
| Rows written            | $1.00 per million        | $3.00                                                  |
| Rows read               | $0.001 per million       | about $0.02                                            |
| Worker CPU time         | $0.02 per million CPU-ms | under $0.10 (waiting on the provider is not CPU time)  |
| Storage                 | $0.20 per GB-month       | about $0.30 for each month a million receipts are kept |

That is **about $4 per million calls**, plus storage. One more cost does not depend on calls: a Durable Object is billed for the time it is awake, at 128 MB. A workspace that is busy around the clock uses at most about 324,000 GB-s a month, which is about $4 beyond the included 400,000 GB-s. Workspaces that are quiet between bursts cost far less, and an open dashboard does not keep it awake, because the live feed uses WebSocket hibernation.

### Example monthly bills

| Calls a month | Plan | Bill               | What dominates                                                        |
| ------------- | ---- | ------------------ | --------------------------------------------------------------------- |
| up to 900,000 | Free | $0                 | nothing                                                               |
| 1 million     | Paid | about $5           | the $5 minimum (everything else is within it)                         |
| 10 million    | Paid | about $16 to $52   | storage at 90 days ($8), awake time if 10 workspaces are busy all day |
| 100 million   | Paid | about $410 to $810 | rows written ($250), storage ($89), awake time                        |

At the planned price of $0.50 per 1,000 receipts after 10,000 free a month, 10 million calls bring in about $5,000 and 100 million about $50,000. Infrastructure stays under 2% of revenue.

## Performance and scale

- **Workspaces scale out without limit.** Each workspace is its own Durable Object, so adding customers adds objects, not load on a shared database.
- **One workspace serves a few hundred metered calls a second.** A Durable Object is single-threaded, and each call is two or three requests to it plus a signature. The `WORKSPACE_LIMIT` rate limit (2,000 requests per 10 seconds) sits just under that. A customer who needs more would get their workspace split by agent; nobody needs that yet.
- **Latency:** Temir adds two short round trips to the workspace's Durable Object, one before and one after the provider call. Model calls take seconds, so this is a small share. The proxy streams responses through as they arrive.
- **Reads stay flat as traffic grows.** The dashboard, budgets and route health read the hourly rollup. Nothing scans raw receipts except export and checkpoint, which the user asks for.

## Abuse

- A request that names a workspace that does not exist creates no storage. The Durable Object checks for its tables and answers 401 or 404 without writing.
- `SIGNUP_LIMIT` allows 5 new workspaces a minute per IP address. `WORKSPACE_LIMIT` caps each workspace at 2,000 requests per 10 seconds. Both are Workers rate limiting bindings, counted per Cloudflare location; they turn a flood away before it reaches storage.
- For more protection, the Free plan includes one Cloudflare WAF rate limiting rule. A good use for it is `POST /api/workspaces` by IP address across all locations.

## Cheaper still, later

- **Archive old receipts to R2.** R2 storage costs $0.015 per GB-month, a thirteenth of Durable Object storage. Moving receipts older than 30 days to R2 as JSONL would cut the storage line by about 90%.
- **Shorter retention on the free tier of the hosted product.** Customers who need 90 days or more pay for it.
