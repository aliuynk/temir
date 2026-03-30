"""
Temir SDK — the trust layer for AI agents.

Every action receipted. Every delegation budgeted. Every interaction auditable.

Quick Start:
    from temir import Agent, interaction, memory, delegate

    @Agent(name="my-agent", pricing={"model": "per_run", "amount_minor": 100})
    class MyAgent:
        cache = memory(scope="tenant", namespace="cache")

        @interaction(trigger="on_ambiguity", timeout=300)
        async def clarify(self, question: str) -> str: ...

        @delegate(helper="sub-agent", budget_ceiling=50)
        async def sub_task(self, data: dict) -> dict: ...

        async def run(self, input_text: str) -> dict:
            return {"result": "processed"}

CLI:
    temir init my-agent     # Scaffold a new agent project
    temir test              # Run locally
    temir deploy            # Publish to marketplace
    temir verify receipt.json  # Verify a receipt

Docs: https://docs.temir.ai
"""

__version__ = "0.2.0"

from .agent import Agent, get_registered_agents
from .interaction import interaction
from .memory import memory, MemoryAccessor
from .delegate import delegate
from .client import TemirClient
from .runtime import LocalRuntime, PlatformRuntime
from .manifest import generate_manifest, generate_manifest_json
from .receipt import verify_receipt, load_receipt, receipt_summary

from . import llm as llm

from .types import (
    Surface,
    PricingModel,
    InteractionTrigger,
    TimeoutAction,
    Responder,
    Priority,
    MemoryScope,
    FeedbackType,
    BudgetStrategy,
    RunStatus,
    AdapterType,
    ModelType,
    ModelInteractionMode,
    CostEventType,
    RenderMode,
    Pricing,
    InteractionInput,
    InteractionPoint,
    MemoryNamespace,
    DelegationTarget,
    RunResult,
    InteractionRequest,
    InteractionResponse,
    Receipt,
    ModelCapabilities,
    AdapterConfig,
    AdapterOutput,
    CostSource,
    CostLineItem,
    CostEvent,
    ReceiptFragment,
    RenderRequest,
    AgentManifest,
)

__all__ = [
    # Core decorators
    "Agent",
    "interaction",
    "memory",
    "delegate",
    # Runtime
    "TemirClient",
    "LocalRuntime",
    "PlatformRuntime",
    # Manifest
    "generate_manifest",
    "generate_manifest_json",
    # Receipt
    "verify_receipt",
    "load_receipt",
    "receipt_summary",
    # Types — Enums
    "Surface",
    "PricingModel",
    "InteractionTrigger",
    "TimeoutAction",
    "Responder",
    "Priority",
    "MemoryScope",
    "FeedbackType",
    "BudgetStrategy",
    "RunStatus",
    "AdapterType",
    "ModelType",
    "ModelInteractionMode",
    "CostEventType",
    "RenderMode",
    # Types — Data classes
    "Pricing",
    "InteractionInput",
    "InteractionPoint",
    "MemoryNamespace",
    "MemoryAccessor",
    "DelegationTarget",
    "RunResult",
    "InteractionRequest",
    "InteractionResponse",
    "Receipt",
    "ModelCapabilities",
    "AdapterConfig",
    "AdapterOutput",
    "CostSource",
    "CostLineItem",
    "CostEvent",
    "ReceiptFragment",
    "RenderRequest",
    "AgentManifest",
    # Registry
    "get_registered_agents",
]
