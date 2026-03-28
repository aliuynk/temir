Status: Active
Owner: Platform / Product
Created: February 2026
Last Updated: March 2026

# Temir AI — Universal Orchestrator Agent

Temir AI is the **flagship agent** on the Temir platform. It is a helper like any other — it runs on the same infrastructure, produces the same receipts, and follows the same rules — but its role is unique: it orchestrates the entire marketplace on behalf of the user.

---

## 1) What It Is

A user talks to **one agent**. That agent:

1. **Understands** the request via an LLM (user's choice of provider)
2. **Discovers** the right helpers from the installed catalog
3. **Plans** the execution sequence and presents it for approval
4. **Delegates** work via the Agent Protocol (Layer 2)
5. **Interacts** mid-run when uncertain (Layer 1)
6. **Remembers** preferences and patterns across sessions (Layer 3)
7. **Returns** aggregated results with a full receipt chain

Every delegation produces a signed receipt. Every interaction is auditable. The user sees the full cost breakdown.

## 2) Multi-Model Support

Model selection is **user-driven**. Temir AI doesn't lock users into one LLM provider:

| Provider | Default Model | Env Variable |
| --- | --- | --- |
| OpenAI | `gpt-4o` | `OPENAI_API_KEY` |
| Anthropic | `claude-sonnet-4-20250514` | `ANTHROPIC_API_KEY` |
| Google Gemini | `gemini-2.0-flash` | `GEMINI_API_KEY` |
| Moonshot Kimi | `moonshot-v1-auto` | `KIMI_API_KEY` / `MOONSHOT_API_KEY` |
| DeepSeek | `deepseek-chat` | `DEEPSEEK_API_KEY` |

Users can also specify any specific model (e.g., `gpt-4o-mini`, `claude-3.5-haiku`, `gemini-2.5-pro`).

The LLM provider abstraction (`temir.llm`) is a standalone module usable by any agent, not just Temir AI. Custom providers can be registered at runtime for enterprise or on-premises deployments.

### Provider Architecture

```
temir.llm.LLM(provider="openai", model="gpt-4o")
    │
    ├── OpenAIProvider     (api.openai.com)
    ├── AnthropicProvider  (api.anthropic.com)
    ├── GeminiProvider     (generativelanguage.googleapis.com)
    ├── KimiProvider       (api.moonshot.cn — OpenAI-compatible)
    ├── DeepSeekProvider   (api.deepseek.com — OpenAI-compatible)
    └── Custom             (register_provider("my-llm", MyProvider))
```

All providers implement the same interface: `complete(messages, tools, ...)` → `LLMResponse`. Tool calling is supported across all providers.

## 3) How It Works

### ReAct Reasoning Loop

Temir AI uses a ReAct-style (Reason → Act → Observe) loop:

```
┌──────────────────────────────────────────────────────────────────┐
│                      Temir AI Reasoning Loop                      │
├──────────────────────────────────────────────────────────────────┤
│                                                                    │
│  User: "Pull invoices, create Xero bills, notify #finance"        │
│     │                                                              │
│  Round 1: THINK                                                    │
│     │  Parse intent: 3 tasks (extract, bill, notify)              │
│     │  Check memory: any learned workflows for this?              │
│     │                                                              │
│  Round 2: ACT → discover_helpers                                  │
│     │  Found: invoice-extractor, xero-bill-creator, slack-notifier│
│     │                                                              │
│  Round 3: ACT → ask_user (confirm plan)                           │
│     │  "Here's my plan: 1) Extract 2) Create bills 3) Notify"    │
│     │  User: "Go ahead"                                           │
│     │                                                              │
│  Round 4: ACT → invoke_helper (invoice-extractor)                 │
│     │  Result: 3 invoices extracted (receipt #1)                   │
│     │                                                              │
│  Round 5: OBSERVE → ambiguity detected                            │
│     │  ACT → ask_user ("Invoice #3 looks like a duplicate")       │
│     │  User: "Skip it"                                            │
│     │                                                              │
│  Round 6: ACT → invoke_helper (xero-bill-creator × 2)            │
│     │  Results: bills XB-001, XB-002 (receipts #2, #3)            │
│     │                                                              │
│  Round 7: ACT → invoke_helper (slack-notifier)                    │
│     │  Result: posted to #finance (receipt #4)                    │
│     │                                                              │
│  Round 8: RESPOND                                                  │
│     │  "Done. Created 2 bills and notified #finance."             │
│     │  Receipt chain: 4 receipts, $2.40 total                     │
│     │  ACT → store_memory (workflow pattern)                      │
│                                                                    │
└──────────────────────────────────────────────────────────────────┘
```

### Tools Available to Temir AI

| Tool | Purpose |
| --- | --- |
| `discover_helpers` | Search the catalog for helpers matching a need |
| `invoke_helper` | Delegate a task to a specific helper (produces receipt) |
| `ask_user` | Ask for clarification or approval (interaction streams) |
| `recall_memory` | Retrieve preferences, past tasks, learned workflows |
| `store_memory` | Save patterns for future use |

## 4) Memory Namespaces

| Namespace | Scope | What It Stores |
| --- | --- | --- |
| `preferences` | User | Preferred model, communication style, approval thresholds |
| `task-history` | Tenant | Past tasks and their outcomes (90-day TTL) |
| `learned-workflows` | Tenant | Recurring task patterns that can be auto-executed |

## 5) Interaction Points

| Interaction | Trigger | Priority | Approval |
| --- | --- | --- | --- |
| `clarify` | `on_ambiguity` | Normal | No |
| `approve_action` | `always` | High | Yes |
| `select_helper` | `conditional` | Normal | No |
| `confirm_plan` | `always` | Normal | No |

## 6) Surfaces

Temir AI is accessible wherever the user already is:

| Surface | UX |
| --- | --- |
| **Console (Web)** | Chat interface with inline receipt chains and execution trees |
| **Slack** | `/temir` command or DM. Interactions as threaded messages. |
| **API** | `POST /v1/runs` with `helperId: "temir-ai"` |
| **Hosted/Embed** | White-label chat widget |
| **Telegram** (planned) | Bot with same interaction model as Slack |

## 7) Manifest

Temir AI's manifest is auto-generated from the decorated class. Key fields:

```json
{
  "name": "temir-ai",
  "surfaces": ["api", "slack", "hosted", "embed"],
  "agent": {
    "agentic": true,
    "delegation": { "enabled": true, "max_depth": 3, "runtime_discovery": true },
    "protocols": ["structured", "streaming", "negotiation"],
    "max_interaction_rounds": 20
  },
  "memory": {
    "enabled": true,
    "namespaces": ["preferences", "task-history", "learned-workflows"],
    "feedback": { "enabled": true, "adaptive": true }
  },
  "interactions": ["clarify", "approve_action", "select_helper", "confirm_plan"]
}
```

## 8) The Flywheel

```
More helpers → Temir AI more capable → more users → more revenue for builders → more helpers
```

Temir AI is the **aggregator** that makes the marketplace valuable as a whole. Individual helpers are useful; Temir AI makes them composable.

## 9) Code Location

| Component | Path |
| --- | --- |
| Agent code | `agents/temir-ai/agent.py` |
| LLM providers | `packages/sdk-python/temir/llm/` |
| Provider registry | `packages/sdk-python/temir/llm/registry.py` |

## 10) Long-Range Vision: One to Rule Them All

The current Temir AI implementation is the **foundation** for a much larger vision. See [Temir AI Vision](./temir-ai-vision.md) for the complete strategic document.

The vision extends Temir AI from a text-focused orchestrator into a **universal AI director** that can:

- Interact with **any kind of AI model** — text, image, video, audio, 3D, interactive, and model types that don't exist yet.
- Operate in **Director Mode** — real-time orchestration of multiple models with live user interaction and progressive rendering.
- Serve results through the **Render Engine** — automatic, surface-adaptive presentation of any output type.
- Stream costs via the **Live Receipt Stream** — real-time cost transparency during orchestration.
- Communicate with models via the **Universal Model Adapter** — protocol-agnostic interaction layer.

### Related Vision Documents

| Document | Description |
| --- | --- |
| [Temir AI Vision](./temir-ai-vision.md) | Strategic north star — "One to Rule Them All" |
| [Universal Model Adapter](./universal-model-adapter.md) | How Temir talks to any AI model |
| [Render Engine](./render-engine.md) | How any output type is served to users |
| [Live Receipt Stream](./live-receipt-stream.md) | Real-time cost transparency |

## Changelog

- March 2026: Added Director Mode, Universal Model Adapter integration, Render Engine, Live Receipt Stream. Version 0.2.0.
- February 2026: Initial implementation. Multi-model support (OpenAI, Anthropic, Gemini, Kimi, DeepSeek). ReAct reasoning loop. Memory, interactions, delegation.
