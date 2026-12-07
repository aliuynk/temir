# Temir models

Temir can sell model access itself: 15 text, image and video models behind one OpenAI-compatible API, paid from a workspace's prepaid credit. The agent key, the agent's budget, its model list and the signed receipt all work exactly as they do for providers the workspace adds itself.

Temir never runs a model. Text models are bought per call from [OpenRouter](https://openrouter.ai), image and video models from [fal](https://fal.ai). There is no fixed cost: Temir only spends what a customer has already paid for.

## Using it

Base URL `https://temir.ai/v1`, API key: an agent key (`tmr_…`).

| Method | Path                       |                                                                             |
| ------ | -------------------------- | --------------------------------------------------------------------------- |
| `GET`  | `/v1/models`               | Public. The catalogue, OpenAI list format, with prices                      |
| `POST` | `/v1/chat/completions`     | OpenAI chat completions for the text models, streaming included             |
| `POST` | `/v1/generations`          | `{model, input, webhook_url?}` for image and video models                   |
| `GET`  | `/v1/generations/:id`      | One generation: the agent key that made it, or the admin key                |
| `GET`  | `/api/catalog`             | Public. Catalogue plus margin, checked date, base URL and top-up limits     |
| `GET`  | `/api/v1/billing`          | Admin key. Balance, held credit, ledger, spend by model this month          |
| `GET`  | `/api/v1/generations`      | Admin key. Recent generations, newest first                                 |
| `POST` | `/api/v1/billing/checkout` | Admin key. `{amount_usd}` (whole dollars, 10–1,000): returns `checkout_url` |

```ts
import OpenAI from 'openai';

const client = new OpenAI({ baseURL: 'https://temir.ai/v1', apiKey: process.env.TEMIR_KEY });
const reply = await client.chat.completions.create({
  model: 'anthropic/claude-sonnet-5.5',
  messages: [{ role: 'user', content: 'Hello' }],
});
```

Images answer in the same request (`200`, `status: "succeeded"`, `output` as the model returns it). Video answers `202` with `status: "processing"` and a `location` header; poll `GET /v1/generations/:id`, or pass an `https` `webhook_url` and Temir posts the finished generation to it. A generation's `id` is also its receipt id.

`input` takes the model's documented fields (see the Models page). Every field that changes the price is checked and made explicit before the request leaves, so a call never costs more than its quote: unknown sizes, too many images or too long a video are refused with `400 temir_invalid_input`. Safety settings and upstream webhooks cannot be overridden.

Text and image responses carry the usual `temir-receipt-id`, `temir-receipt-url` and `temir-cost-usd` headers, plus `temir-balance-usd` with the credit left. A video's receipt is signed when the job finishes, under the id the `202` already returned.

### Errors

| Status | `error.type`                | When                                                                         |
| ------ | --------------------------- | ---------------------------------------------------------------------------- |
| 400    | `temir_invalid_input`       | The input would be priced differently than allowed, or is malformed          |
| 401    | `temir_unauthorized`        | No agent key, or a revoked one                                               |
| 402    | `temir_insufficient_credit` | The credit does not cover the call's minimum (text) or quote (images, video) |
| 402    | `temir_budget_exceeded`     | The agent's daily or monthly budget would be crossed                         |
| 403    | `temir_model_not_allowed`   | The model is not on the agent's model list                                   |
| 403    | `temir_route_not_allowed`   | The agent's provider list does not include `temir`                           |
| 404    | `temir_unknown_model`       | No such model; the message lists the ones that exist                         |
| 503    | `temir_model_unavailable`   | The instance has not switched that kind of model on; nothing is charged      |

Refusals from policy or credit get a signed receipt, like every other refusal.

## Prices

Each model costs the upstream's list price plus 20% (`MARKUP_BPS` in `apps/edge/src/catalog.ts`). Prices are integer micro-dollars and the catalogue records the date they were checked.

- **Text** is billed per token from the usage the upstream reports, and never under what OpenRouter itself charged (`usage.cost`) plus the markup, so dearer cache writes are covered. Cached input is billed at the cached rate where the model has one. Before a call, Temir holds the most it can cost against the credit: every byte of text counted as a token (a token is at least one byte), 5,000 tokens per image, the whole context window for audio, files or video, input priced as a cache write, and all of the output limit for every choice (`n`, at most 8). A request without `max_tokens` gets one from Temir: 16,384 (plus any reasoning budget), or less if the credit cannot pay for that. Temir also sends OpenRouter a `max_price` so the upstream can never charge more than the list price.
- A stream the client hangs up on is still settled: Temir asks OpenRouter what the generation cost. If that cannot be found out, the call is charged its hold, because the provider may bill it in full.
- **Images** are billed per image that comes back, by resolution where the price depends on it.
- **Video** is billed per second, by resolution or audio where the price depends on it.
- A refused prompt, a failed job or an upstream error costs nothing, and its hold is released.

`pnpm ops check` compares the catalogue with OpenRouter's and fal's current prices and lists models whose upstream price rose. Update the catalogue before it costs margin.

## Credit

A workspace's balance is everything credited (top-ups, grants) minus everything Temir-sold calls have cost. It is computed from the same hourly rollup that budgets use, so a call writes no extra row for billing. Calls in flight hold their maximum until they settle; video holds stay in the generation row until the job finishes.

Top-ups go through [Dodo Payments](https://dodopayments.com), the merchant of record: Dodo takes the card, charges the tax that applies, sends the invoice and pays out to the operator. A pay-what-you-want product named "Temir credit" is created on the first checkout. Temir credits the workspace when Dodo's signed `payment.succeeded` webhook arrives, once per payment, and only after reading the payment back from Dodo's API: it must be `succeeded`, for this workspace and amount, and the credit is never more than was paid, tax excluded (in dollars, or what settled in dollars). If Dodo cannot be asked, the webhook answers 503 and Dodo sends it again. Temir takes credit back on `refund.succeeded` and when a dispute opens (never more than the payment added), and gives back exactly what a dispute took if it is won.

Payments made with a test key become **test credit**: listed in the ledger and on Billing, never spendable, because no money moved. Use `pnpm ops credit` to give credit for trying models. `pnpm ops audit <workspace>` compares the balance a workspace serves from memory with the one its ledger adds up to.

## Switching it on (operator)

Everything ships switched off. Models show **Soon** and answer `503`, and card payments stay off, until these Worker secrets exist (Cloudflare dashboard → Workers & Pages → temir → Settings → Variables and Secrets, type **Secret**):

| Secret                | From                                                                        | Switches on              |
| --------------------- | --------------------------------------------------------------------------- | ------------------------ |
| `OPENROUTER_API_KEY`  | openrouter.ai → Keys. Set a credit limit on the key.                        | The 8 text models        |
| `FAL_KEY`             | fal.ai → Dashboard → Keys, scope API                                        | The 7 image/video models |
| `DODO_API_KEY`        | Dodo dashboard → Developer → API keys (`dodo_test_…` uses test mode)        | Card top-ups             |
| `DODO_WEBHOOK_SECRET` | Optional. Only for a webhook endpoint created by hand in the Dodo dashboard | —                        |

With the API key alone, Temir registers its webhook endpoint (`https://temir.ai/api/billing/dodo`) at Dodo the first time someone opens Billing or pays, reads the endpoint's signing secret through the API and stores it encrypted with the master key. A test key and a live key each get their own endpoint and product, so moving to live mode is replacing the key.

When a top-up fails, Billing shows Dodo's own reason and the Worker log has one line: `Checkout failed (live mode): Dodo POST /checkouts answered 4xx: CODE: message`. A key made in live mode works only after Dodo has verified the business; until then use a key made in test mode. Billing shows a "Test mode" badge and the test card while a test key is set.

`pnpm ops status` shows what is on, whether payments run in test or live mode, and the ledger totals. `pnpm ops credit <workspace> <usd> [note]` grants credit by hand (a negative amount takes it back). Both derive the operator token from `TEMIR_MASTER_KEY` locally; the key never leaves the machine.

Keep enough prepaid balance at OpenRouter and fal to cover the credit customers hold. OpenRouter charges 5.5% (at least $0.80) on credit purchases; fal credits expire after a year.

**Before switching models on for customers, get written permission to resell from OpenRouter and fal.** Both terms of service forbid reselling API access or exposing their APIs directly to end users without an agreement. The code does not depend on either: any upstream with per-call billing can replace them behind the same catalogue.

## Cost to run

A text call writes the same three rows as any other metered call. An image adds one row (the generation), a video two (created and finished). The 30-second poll that rescues video jobs whose webhook never arrived runs only while a workspace has one in progress. See [costs.md](costs.md).
