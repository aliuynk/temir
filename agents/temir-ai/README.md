# Temir AI

The universal orchestrator agent for the Temir platform.

Temir AI sits on top of the entire marketplace. It understands what users need, discovers the right helpers, delegates work, asks for clarification when uncertain, and remembers preferences across sessions.

## Model Support

Users choose their preferred LLM provider:

| Provider | Models | Env Variable |
|---|---|---|
| OpenAI | gpt-4o, gpt-4o-mini, o1, o3-mini | `OPENAI_API_KEY` |
| Anthropic | claude-sonnet-4-20250514, claude-3.5-haiku | `ANTHROPIC_API_KEY` |
| Google Gemini | gemini-2.0-flash, gemini-2.5-pro | `GEMINI_API_KEY` |
| Moonshot Kimi | moonshot-v1-auto, moonshot-v1-128k | `KIMI_API_KEY` |
| DeepSeek | deepseek-chat, deepseek-reasoner | `DEEPSEEK_API_KEY` |

## How It Works

```
User: "Pull last month's invoices, create Xero bills, and post to #finance"

Temir AI:
  1. Discovers: invoice-extractor, xero-bill-creator, slack-notifier
  2. Presents plan → User confirms
  3. Delegates: invoice-extractor (receipt #1)
  4. Interaction: "Found 3 invoices. One looks duplicate. Include?" → User responds
  5. Delegates: xero-bill-creator × 2 (receipt #2, #3)
  6. Delegates: slack-notifier (receipt #4)
  7. Returns: summary + receipt chain ($2.40 total)
```

## Test Locally

```bash
cd agents/temir-ai
PYTHONPATH=../../packages/sdk-python temir test --module agent \
    --inputs '{"message": "Summarize this text: AI agents are transforming how we work."}'
```

## Architecture

```
User Message
    │
    ▼
Temir AI (ReAct Loop)
    ├── Think: Parse intent, check memory
    ├── Act: discover_helpers → invoke_helper
    ├── Observe: Check results
    ├── Interact: clarify / approve_action / select_helper
    └── Respond: Aggregate results + receipt chain
```

Every delegation produces a signed receipt. Every interaction is auditable. The user sees the full cost breakdown.
