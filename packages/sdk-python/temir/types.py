"""Core type definitions for the Temir SDK."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Literal, Optional, Sequence


# ─────────────────────────────────────────────────────────────────────────────
# Enums
# ─────────────────────────────────────────────────────────────────────────────

class Surface(str, Enum):
    SLACK = "slack"
    HOSTED = "hosted"
    EMBED = "embed"
    API = "api"
    NOTION = "notion"
    CONSOLE = "console"


class PricingModel(str, Enum):
    PER_RUN = "per_run"
    CREDIT_BUCKET = "credit_bucket"
    HYBRID = "hybrid"
    FREE = "free"


class InteractionTrigger(str, Enum):
    ALWAYS = "always"
    CONDITIONAL = "conditional"
    ON_AMBIGUITY = "on_ambiguity"
    ON_ERROR = "on_error"
    ON_THRESHOLD = "on_threshold"


class TimeoutAction(str, Enum):
    USE_DEFAULTS = "use_defaults"
    SKIP = "skip"
    FAIL = "fail"
    AUTO_APPROVE = "auto_approve"


class Responder(str, Enum):
    HUMAN = "human"
    AGENT = "agent"
    ANY = "any"


class Priority(str, Enum):
    LOW = "low"
    NORMAL = "normal"
    HIGH = "high"
    CRITICAL = "critical"


class MemoryScope(str, Enum):
    GLOBAL = "global"
    TENANT = "tenant"
    USER = "user"
    SESSION = "session"


class FeedbackType(str, Enum):
    RATING = "rating"
    THUMBS = "thumbs"
    TEXT = "text"
    CORRECTION = "correction"


class BudgetStrategy(str, Enum):
    PROPORTIONAL = "proportional"
    FIXED_CEILING = "fixed_ceiling"
    UNLIMITED = "unlimited"


class RunStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    AWAITING_INTERACTION = "awaiting_interaction"
    AWAITING_SUB_AGENT = "awaiting_sub_agent"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    CANCELLED = "cancelled"


# ─────────────────────────────────────────────────────────────────────────────
# Data Classes
# ─────────────────────────────────────────────────────────────────────────────

@dataclass
class Pricing:
    model: PricingModel = PricingModel.PER_RUN
    amount_minor: int = 0
    currency: str = "USD"
    platform_take_pct: float = 20.0


@dataclass
class InteractionInput:
    name: str
    type: Literal["string", "enum", "boolean", "json", "file"] = "string"
    label: str | None = None
    description: str | None = None
    required: bool = True
    options: list[dict[str, str]] | None = None
    dynamic: bool = False
    default: Any = None


@dataclass
class InteractionPoint:
    name: str
    label: str | None = None
    description: str | None = None
    trigger: InteractionTrigger = InteractionTrigger.ALWAYS
    condition_expr: str | None = None
    inputs: list[InteractionInput] = field(default_factory=list)
    timeout_seconds: int = 300
    timeout_action: TimeoutAction = TimeoutAction.FAIL
    responder: Responder = Responder.ANY
    priority: Priority = Priority.NORMAL
    requires_approval: bool = False


@dataclass
class MemoryNamespace:
    name: str
    scope: MemoryScope = MemoryScope.TENANT
    description: str | None = None
    max_entries: int = 1000
    ttl_seconds: int = 0


@dataclass
class DelegationTarget:
    helper_id: str
    version: str | None = None
    budget_ceiling_minor: int = 0
    timeout_ms: int = 60000
    await_result: bool = True


@dataclass
class RunResult:
    run_id: str
    status: RunStatus
    outputs: dict[str, Any] = field(default_factory=dict)
    receipt_id: str | None = None
    error: dict[str, Any] | None = None
    cost_minor: int = 0
    duration_ms: int = 0


@dataclass
class InteractionRequest:
    interaction_id: str
    interaction_name: str
    prompt: str
    context: dict[str, Any] = field(default_factory=dict)
    dynamic_options: dict[str, list[dict]] | None = None
    inputs: list[InteractionInput] = field(default_factory=list)
    deadline: str = ""
    priority: Priority = Priority.NORMAL


@dataclass
class InteractionResponse:
    interaction_id: str
    action: Literal["respond", "skip", "abort"] = "respond"
    data: dict[str, Any] = field(default_factory=dict)
    message: str | None = None


@dataclass
class Receipt:
    schema: str
    run_id: str
    helper: dict[str, str]
    tenant_id: str
    surface: str
    timestamps: dict[str, str]
    inputs: dict[str, Any]
    steps: list[dict[str, Any]]
    result: dict[str, Any]
    costs: dict[str, Any]
    royalties: list[dict[str, Any]]
    host: dict[str, Any]
    signature: dict[str, Any] | None = None
    delegation: dict[str, Any] | None = None


@dataclass
class AgentManifest:
    """Auto-generated manifest from decorated agent class."""
    schema: str = "temir.manifest.v1"
    name: str = ""
    version: str = "0.1.0"
    description: str = ""
    long_description: str | None = None
    categories: list[str] = field(default_factory=list)
    surfaces: list[str] = field(default_factory=lambda: ["api"])
    owner_account_id: str = ""
    inputs: list[dict] = field(default_factory=list)
    outputs: list[dict] = field(default_factory=list)
    pricing: dict = field(default_factory=lambda: {"model": "per_run", "amount_minor": 0, "currency": "USD"})
    interactions: list[dict] = field(default_factory=list)
    agent: dict | None = None
    memory: dict | None = None
    host_requirements: dict = field(default_factory=lambda: {"level": "L1"})
