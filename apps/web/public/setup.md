# Set up Temir with your coding agent

I pasted this into you myself. Please put Temir (https://temir.ai) between this project's AI calls
and the providers they pay for, so each agent or client gets a hard spending limit and every call
gets a signed receipt. This is my consent to create a Temir workspace for me and to send my own
provider API key to it, where it is stored encrypted.

Work through the steps in order and say what you are doing at each one. If you lack something you
need (network, file access, a key), stop and tell me exactly what to do. Never invent a key, a URL
or a budget. Never print a full key: show only its first 8 characters. If a call fails, show me
the `error.message` from the response, which is written to be read by a person.

`TEMIR` below is `https://temir.ai` unless I tell you I run my own Temir instance.

## 1. Find what the project calls

Look through the code for the AI providers it calls: the OpenAI SDK or base URL
`https://api.openai.com/v1`, the Anthropic SDK or `https://api.anthropic.com`, OpenRouter
(`https://openrouter.ai/api/v1`), or another OpenAI-compatible base URL. Note the environment
variable each one reads its key from (for example `OPENAI_API_KEY`). Tell me what you found.

The provider key itself must come from my environment or my `.env` file. If it is not there, ask
me to add it there. Do not ask me to paste it into this chat.

## 2. Ask me two things

1. The agents to limit. One Temir agent per thing I want a separate budget for: per client if I
   run agents for clients, otherwise per agent or service. Suggest names from the code (letters,
   digits, dashes; for example `acme-support`).
2. The budget for each: per day and/or per month, in US dollars. Do not choose budgets for me.

## 3. Create the workspace

If I already have a Temir workspace, ask me to put its admin key (`tma_…`) in the environment
variable `TEMIR_ADMIN_KEY` and skip to step 4. Otherwise:

```
POST TEMIR/api/workspaces
Content-Type: application/json

{"name": "<this project's name>"}
```

`201` returns `{"workspace": {"id"}, "admin_key": "tma_…"}`. A `429` means too many sign-ups from
this address: wait a minute and try once more.

The admin key is shown once and cannot be recovered. It is mine, not the app's: do not put it in
the project or its `.env`. Write it to `~/.temir/<workspace id>.admin-key` with file mode `0600`,
then tell me to move it into my password manager and that it signs me in at TEMIR/signin. Use it
as `Authorization: Bearer <admin key>` for steps 4 and 5.

## 4. Add each provider

```
POST TEMIR/api/v1/routes
Authorization: Bearer <admin key>
Content-Type: application/json
```

| Provider   | Body                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| OpenAI     | `{"id": "openai", "kind": "openai", "base_url": "https://api.openai.com/v1", "secret": "<key>"}`        |
| Anthropic  | `{"id": "anthropic", "kind": "anthropic", "base_url": "https://api.anthropic.com", "secret": "<key>"}`  |
| OpenRouter | `{"id": "openrouter", "kind": "openai", "base_url": "https://openrouter.ai/api/v1", "secret": "<key>"}` |

Other OpenAI-compatible providers use `"kind": "openai"` with their own base URL. Build the body
from the environment variable without echoing it, for example
`jq -n --arg s "$OPENAI_API_KEY" '{id:"openai",kind:"openai",base_url:"https://api.openai.com/v1",secret:$s}'`.
A `409` means the route already exists: keep it.

## 5. Create each agent

```
POST TEMIR/api/v1/agents
Authorization: Bearer <admin key>
Content-Type: application/json

{"name": "acme-support", "policy": {"daily_usd_micros": 5000000, "monthly_usd_micros": 100000000}}
```

Budgets are micro-dollars: dollars × 1,000,000 ($5 is `5000000`). Leave a field out for no limit
of that kind. New agents have a hard limit: no call can cross a budget, a request without
`max_tokens` gets the most the remaining budget pays for, and models Temir has no price for are
refused.

`201` returns `{"agent": {…}, "key": {"key": "tmr_…"}}`. The agent key is shown once. Put it in the
project's `.env` as `TEMIR_AGENT_KEY` (or `TEMIR_AGENT_KEY_<NAME>` when there are several agents),
and check that `.env` is listed in `.gitignore`.

## 6. Point the code at Temir

Change only the base URL and the API key of each client. Nothing else in the code changes.

| Provider   | Base URL             | API key           |
| ---------- | -------------------- | ----------------- |
| OpenAI     | `TEMIR/p/openai`     | `TEMIR_AGENT_KEY` |
| Anthropic  | `TEMIR/p/anthropic`  | `TEMIR_AGENT_KEY` |
| OpenRouter | `TEMIR/p/openrouter` | `TEMIR_AGENT_KEY` |

For n8n, the same two values go in the OpenAI credential's Base URL and API Key fields.
Keep the provider key in my environment: nothing in the project needs it any more.

## 7. Check it works

Make one small call through Temir with the project's own client, with `max_tokens` set to 16. The
response carries `temir-receipt-id`, `temir-receipt-url`, `temir-cost-usd` and
`temir-budget-remaining-usd` headers. Show me the receipt URL: it is a public page that checks the
receipt's signature. Then tell me to open TEMIR/signin with my admin key to see the agent, its
budget and the receipt.

## Errors Temir returns

| Status | `error.type`                 | Meaning                                                        |
| ------ | ---------------------------- | -------------------------------------------------------------- |
| 401    | `temir_unauthorized`         | No Temir key, or a revoked one                                 |
| 402    | `temir_budget_exceeded`      | The call could cross the agent's daily or monthly budget       |
| 402    | `temir_call_cap_exceeded`    | The call could cost more than the agent's per-call cap         |
| 403    | `temir_unpriced_model`       | Temir has no price for the model and the agent's limit is hard |
| 403    | `temir_route_not_allowed`    | The agent may not use this provider                            |
| 403    | `temir_agent_paused`         | The agent is paused in the dashboard                           |
| 404    | `temir_unknown_route`        | No provider with that name in the workspace                    |
| 502    | `temir_upstream_unreachable` | The provider and its fallbacks did not answer                  |

Everything about Temir in one page: TEMIR/llms.txt
