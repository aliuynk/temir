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


class AdapterType(str, Enum):
    HTTP = "http"
    STREAMING = "streaming"
    WEBSOCKET = "websocket"
    GRPC = "grpc"
    ASYNC_JOB = "async_job"
    FILE_EXCHANGE = "file_exchange"
    EMBEDDED = "embedded"
    CUSTOM = "custom"


class ModelType(str, Enum):
    TEXT_TO_TEXT = "text-to-text"
    TEXT_TO_IMAGE = "text-to-image"
    TEXT_TO_VIDEO = "text-to-video"
    TEXT_TO_AUDIO = "text-to-audio"
    TEXT_TO_3D = "text-to-3d"
    TEXT_TO_CODE = "text-to-code"
    IMAGE_TO_TEXT = "image-to-text"
    IMAGE_TO_IMAGE = "image-to-image"
    AUDIO_TO_TEXT = "audio-to-text"
    VIDEO_TO_TEXT = "video-to-text"
    MULTIMODAL = "multimodal"
    INTERACTIVE = "interactive"
    STRUCTURED = "structured"
    GENERATIVE = "generative"


class ModelInteractionMode(str, Enum):
    REQUEST_RESPONSE = "request_response"
    STREAMING = "streaming"
    PROGRESSIVE = "progressive"
    BIDIRECTIONAL = "bidirectional"
    ASYNC = "async"
    BATCH = "batch"


class CostEventType(str, Enum):
    SESSION_STARTED = "cost_session_started"
    ESTIMATE = "cost_estimate"
    TICK = "cost_tick"
    MILESTONE = "cost_milestone"
    WARNING = "cost_warning"
    SESSION_COMPLETED = "cost_session_completed"


class RenderMode(str, Enum):
    AUTO = "auto"
    STATIC = "static"
    STREAMING = "streaming"
    PROGRESSIVE = "progressive"
    INTERACTIVE = "interactive"
    REACTIVE = "reactive"
    COMPOSITE = "composite"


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
class ModelCapabilities:
    """Declares what a model can do — used by the orchestrator for model selection."""
    model_id: str = ""
    model_type: ModelType = ModelType.TEXT_TO_TEXT
    input_types: list[str] = field(default_factory=lambda: ["text/plain"])
    output_types: list[str] = field(default_factory=lambda: ["text/plain"])
    interaction_modes: list[ModelInteractionMode] = field(
        default_factory=lambda: [ModelInteractionMode.REQUEST_RESPONSE],
    )
    max_input_size: int | None = None
    max_output_size: int | None = None
    estimated_latency_ms: int | None = None
    supports_cancellation: bool = False
    supports_streaming: bool = False
    supports_interaction: bool = False
    supports_progress: bool = False


@dataclass
class AdapterConfig:
    """Configuration for how the platform connects to an AI model."""
    type: AdapterType = AdapterType.HTTP
    endpoint: str | None = None
    provider: str | None = None
    model_id: str | None = None
    auto_config: bool = False
    auth: dict[str, Any] | None = None
    input_mapping: dict[str, str] | None = None
    output_mapping: dict[str, str] | None = None
    timeout_ms: int = 30000
    retry_policy: dict[str, Any] | None = None
    headers: dict[str, str] | None = None


@dataclass
class AdapterOutput:
    """A single output produced by a model adapter."""
    content_type: str = "text/plain"
    data: dict[str, Any] = field(default_factory=dict)
    metadata: dict[str, Any] | None = None


@dataclass
class CostSource:
    """Identifies which model/helper generated a cost."""
    model_id: str = ""
    model_name: str | None = None
    helper_id: str | None = None
    builder_id: str | None = None
    invocation_id: str = ""


@dataclass
class CostLineItem:
    """A single cost line item for granular breakdown."""
    resource: str = ""
    quantity: float = 0.0
    unit_label: str = ""
    unit_cost_minor: float = 0.0
    total_minor: int = 0


@dataclass
class CostEvent:
    """A cost event for the live receipt stream."""
    type: CostEventType = CostEventType.TICK
    source: CostSource | None = None
    cumulative_minor: int = 0
    delta_minor: int = 0
    resource: str | None = None
    quantity: float | None = None
    message: str | None = None


@dataclass
class ReceiptFragment:
    """Data produced by a single adapter invocation, assembled into the final receipt."""
    invocation_id: str = ""
    model_id: str = ""
    helper_id: str | None = None
    builder_id: str | None = None
    started_at: str = ""
    completed_at: str = ""
    duration_ms: int = 0
    cost_minor: int = 0
    input_hash: str = ""
    output_hash: str = ""
    line_items: list[CostLineItem] = field(default_factory=list)
    adapter_type: AdapterType = AdapterType.HTTP


@dataclass
class RenderRequest:
    """Request to render an output to the user."""
    content_type: str = "text/plain"
    data: dict[str, Any] = field(default_factory=dict)
    render_mode: RenderMode = RenderMode.AUTO
    label: str = ""
    source_model: str = ""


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
