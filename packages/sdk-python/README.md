# temir-sdk

**The trust layer for AI agents.** Deploy agents with signed receipts, scoped budgets, mid-run interactions, and cross-agent delegation.

```bash
pip install temir-sdk
```

## 30-Second Example

```python
from temir import Agent, interaction, memory, delegate

@Agent(
    name="invoice-processor",
    description="Extract invoice data and create bills",
    pricing={"model": "per_run", "amount_minor": 100},  # $1.00
    surfaces=["slack", "api", "hosted"],
    feedback_enabled=True,
)
class InvoiceProcessor:
    # Memory: learns vendor mappings across runs
    vendor_cache = memory(scope="tenant", namespace="vendor-mappings")

    # Interaction: asks humans when uncertain
    @interaction(trigger="on_ambiguity", timeout=300, responder="human")
    async def confirm_vendor(self, candidates: list[dict]) -> str:
        """Which vendor matches this invoice?"""
        return {"type": "enum", "options": candidates}

    # Delegation: invokes other agents
    @delegate(helper="xero-bill-creator", budget_ceiling=200)
    async def create_bill(self, data: dict) -> dict:
        """Create a draft bill in Xero."""
        return data

    async def run(self, invoice_pdf: bytes) -> dict:
        extracted = await self.extract_fields(invoice_pdf)

        # Check memory first
        vendor = await self.vendor_cache.get(extracted["vendor_name"])
        if not vendor:
            vendor = await self.confirm_vendor(extracted["vendor_candidates"])
            await self.vendor_cache.set(extracted["vendor_name"], vendor, confidence=0.9)

        bill = await self.create_bill({"vendor": vendor, "amount": extracted["total"]})
        return {"vendor": vendor, "bill_id": bill["xero_bill_id"]}
```

## CLI

```bash
temir init my-agent          # Scaffold a new agent project
temir test --module agent    # Run locally with mock interactions
temir deploy --module agent  # Publish to the Temir marketplace
temir manifest --module agent # Generate and print the manifest
temir verify receipt.json    # Verify a receipt signature
temir agents --module agent  # List registered agents
```

## What Makes This Different

| Feature | Temir | Other Agent Frameworks |
|---|---|---|
| **Signed receipts** | Every action produces a verifiable, signed receipt | No audit trail |
| **Per-run billing** | Built-in pricing, ledger, payouts | You build your own |
| **Mid-run interaction** | Declarative `@interaction` points with timeouts | Chat-only or none |
| **Agent delegation** | `@delegate` with scoped tokens and budget caps | Uncontrolled tool calls |
| **Scoped memory** | `memory()` with tenant/user/session scoping | Global or none |
| **Multi-surface** | Same agent on Slack, web, API, embeds | Single-surface |
| **Trust layer** | Receipts, tokens, budgets, ledger | Trust the developer |

## Core Concepts

### @Agent — Define Your Agent

The `@Agent` decorator transforms a Python class into a deployable Temir agent. It auto-generates the manifest, handles interaction routing, memory binding, and delegation.

```python
@Agent(
    name="my-agent",
    pricing={"model": "per_run", "amount_minor": 50},
    surfaces=["api"],
)
class MyAgent:
    async def run(self, input_text: str) -> dict:
        return {"output": f"Processed: {input_text}"}
```

### @interaction — Mid-Run Human/Agent Input

Declare points where your agent can pause and ask for input. Interactions are bounded by timeouts, auditable in receipts, and work across all surfaces.

```python
@interaction(
    trigger="on_ambiguity",
    timeout=300,            # 5 minutes
    timeout_action="fail",  # fail if no response
    responder="human",      # only humans can respond
    priority="high",        # UI urgency hint
)
async def confirm_action(self, proposed_action: dict) -> dict:
    """Should I proceed with this action?"""
    return proposed_action  # context for the interaction UI
```

### memory() — Persistent Context Across Runs

Agents remember. Memory is scoped to tenants, users, or sessions — never leaked across boundaries.

```python
class MyAgent:
    cache = memory(scope="tenant", namespace="learned-mappings", max_entries=1000)
    prefs = memory(scope="user", namespace="preferences", ttl=7776000)  # 90 days

    async def run(self, input_text: str) -> dict:
        cached = await self.cache.get(input_text)
        if cached:
            return cached
        result = {"output": "computed"}
        await self.cache.set(input_text, result, confidence=0.8)
        return result
```

### @delegate — Agent-to-Agent Composition

One agent invokes another. Child runs get scoped tokens (never more permissions than parent) and capped budgets.

```python
@delegate(helper="translator", budget_ceiling=100, timeout_ms=30000)
async def translate(self, text: str, target_lang: str) -> dict:
    """Translate text to target language."""
    return {"text": text, "target_lang": target_lang}
```

## Local Testing

Test your agent without a platform connection:

```python
from temir import LocalRuntime

runtime = LocalRuntime(auto_approve_interactions=True)
result = await runtime.run(InvoiceProcessor, inputs={"invoice_pdf": b"..."})
print(result.status)   # RunStatus.SUCCEEDED
print(result.outputs)  # {"vendor": "ACME", "bill_id": "XB-001"}
```

Or use the CLI:

```bash
temir test --module agent --inputs '{"input_text": "hello"}'
```

## Receipt Verification

Verify that a receipt was signed by a trusted host:

```python
from temir import load_receipt, verify_receipt

receipt = load_receipt("receipt.json")
result = await verify_receipt(receipt)
print(result.valid)    # True
print(result.signer)   # Host key ID
```

Or use the CLI:

```bash
temir verify receipt.json
```

## Environment Variables

| Variable | Description |
|---|---|
| `TEMIR_ACCESS_TOKEN` | Bearer access token for authenticated platform operations such as `temir deploy` |
| `TEMIR_API_KEY` | Backward-compatible fallback for `TEMIR_ACCESS_TOKEN` |
| `TEMIR_API_URL` | API base URL (default: `https://api.temir.ai`) |
| `TEMIR_TENANT_ID` | Tenant ID required by builder endpoints when deploying/publishing helpers |

## License

Apache 2.0
