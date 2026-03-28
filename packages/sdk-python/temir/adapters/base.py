"""
Base adapter interface for the Universal Model Adapter protocol.

All adapters implement this interface. The orchestrator calls invoke()
and reacts to the event stream — it never needs to know the underlying
transport protocol.
"""

from __future__ import annotations

import hashlib
import json
import time
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, AsyncIterator

from ..types import (
    AdapterConfig,
    AdapterOutput,
    AdapterType,
    CostLineItem,
    ModelCapabilities,
    ReceiptFragment,
)

AdapterEvent = dict[str, Any]


@dataclass
class InvocationOptions:
    """Options controlling how an adapter invocation behaves."""
    budget_ceiling_minor: int = 0
    timeout_ms: int = 30000
    stream: bool = False
    run_id: str = ""
    tenant_id: str = ""
    trace_context: dict[str, str] = field(default_factory=dict)


class CostTracker:
    """Accumulates cost during an adapter invocation and produces cost events."""

    def __init__(self, budget_ceiling_minor: int = 0):
        self._budget_ceiling = budget_ceiling_minor
        self._cumulative: int = 0
        self._line_items: list[CostLineItem] = []
        self._start_time = time.monotonic()

    @property
    def cumulative_minor(self) -> int:
        return self._cumulative

    def tick(self, delta_minor: int, resource: str = "", quantity: float = 0.0) -> AdapterEvent:
        """Record a cost increment and return a cost_tick event."""
        self._cumulative += delta_minor
        if resource and quantity > 0:
            unit_cost = delta_minor / quantity if quantity else 0
            self._line_items.append(CostLineItem(
                resource=resource,
                quantity=quantity,
                unit_label=resource,
                unit_cost_minor=unit_cost,
                total_minor=delta_minor,
            ))
        return {
            "type": "cost_tick",
            "timestamp": _now_iso(),
            "cumulative_minor": self._cumulative,
            "delta_minor": delta_minor,
            "resource": resource or None,
            "quantity": quantity or None,
        }

    def would_exceed_budget(self, additional_minor: int = 0) -> bool:
        if self._budget_ceiling <= 0:
            return False
        return (self._cumulative + additional_minor) > self._budget_ceiling

    def finalize(self) -> dict[str, Any]:
        elapsed_ms = int((time.monotonic() - self._start_time) * 1000)
        return {
            "total_minor": self._cumulative,
            "duration_ms": elapsed_ms,
            "line_items": [
                {
                    "resource": li.resource,
                    "quantity": li.quantity,
                    "unit_label": li.unit_label,
                    "unit_cost_minor": li.unit_cost_minor,
                    "total_minor": li.total_minor,
                }
                for li in self._line_items
            ],
        }


class BaseAdapter(ABC):
    """
    Abstract base class for all model adapters.

    Subclasses implement _invoke() which yields AdapterEvents.
    The base class provides lifecycle management, cost tracking,
    and receipt fragment generation.
    """

    def __init__(self, config: AdapterConfig, capabilities: ModelCapabilities | None = None):
        self._config = config
        self._capabilities = capabilities
        self._invocation_id = ""
        self._cancelled = False

    @property
    def adapter_type(self) -> AdapterType:
        return self._config.type

    @property
    def config(self) -> AdapterConfig:
        return self._config

    @property
    def capabilities(self) -> ModelCapabilities | None:
        return self._capabilities

    async def invoke(
        self,
        input_data: dict[str, Any],
        options: InvocationOptions | None = None,
    ) -> AsyncIterator[AdapterEvent]:
        """
        Invoke the model and yield adapter events.

        This is the main entry point. It wraps _invoke() with:
        - Lifecycle events (started, completed/failed)
        - Cost tracking
        - Receipt fragment generation
        - Cancellation support
        """
        opts = options or InvocationOptions()
        self._invocation_id = f"inv_{uuid.uuid4().hex[:12]}"
        self._cancelled = False
        tracker = CostTracker(opts.budget_ceiling_minor)
        input_hash = _hash_data(input_data)

        yield {
            "type": "started",
            "timestamp": _now_iso(),
            "model_id": self._config.model_id or self._config.provider or "unknown",
            "adapter_id": self._invocation_id,
            "estimated_duration_ms": (
                self._capabilities.estimated_latency_ms if self._capabilities else None
            ),
        }

        output: AdapterOutput | None = None
        error: dict[str, Any] | None = None
        start_time = time.monotonic()

        try:
            async for event in self._invoke(input_data, opts, tracker):
                if self._cancelled:
                    break
                yield event

                if event.get("type") == "completed":
                    output = AdapterOutput(
                        content_type=event.get("content_type", "application/json"),
                        data=event.get("output", {}),
                        metadata=event.get("metadata"),
                    )
        except Exception as exc:
            error = {"code": type(exc).__name__, "message": str(exc)}
            yield {
                "type": "failed",
                "timestamp": _now_iso(),
                "error": error,
                "cost_minor": tracker.cumulative_minor,
                "retryable": _is_retryable(exc),
            }
            return

        duration_ms = int((time.monotonic() - start_time) * 1000)
        cost_summary = tracker.finalize()

        if output and not error:
            output_hash = _hash_data(output.data)
            receipt_fragment = ReceiptFragment(
                invocation_id=self._invocation_id,
                model_id=self._config.model_id or "",
                helper_id=None,
                started_at=_now_iso(),
                completed_at=_now_iso(),
                duration_ms=duration_ms,
                cost_minor=cost_summary["total_minor"],
                input_hash=input_hash,
                output_hash=output_hash,
                line_items=[
                    CostLineItem(**li) for li in cost_summary["line_items"]
                ],
                adapter_type=self._config.type,
            )

            yield {
                "type": "completed",
                "timestamp": _now_iso(),
                "output": output.data,
                "content_type": output.content_type,
                "metadata": output.metadata,
                "duration_ms": duration_ms,
                "total_cost_minor": cost_summary["total_minor"],
                "receipt_fragment": {
                    "invocation_id": receipt_fragment.invocation_id,
                    "model_id": receipt_fragment.model_id,
                    "duration_ms": receipt_fragment.duration_ms,
                    "cost_minor": receipt_fragment.cost_minor,
                    "input_hash": receipt_fragment.input_hash,
                    "output_hash": receipt_fragment.output_hash,
                },
            }

    @abstractmethod
    async def _invoke(
        self,
        input_data: dict[str, Any],
        options: InvocationOptions,
        tracker: CostTracker,
    ) -> AsyncIterator[AdapterEvent]:
        """
        Subclass implementation of the model invocation.

        Yields adapter events (progress, chunk, cost_tick, etc.).
        The completed/failed events are handled by the base class.
        """
        ...

    async def cancel(self) -> None:
        """Cancel the current invocation."""
        self._cancelled = True
        await self._on_cancel()

    async def _on_cancel(self) -> None:
        """Override to perform cleanup on cancellation."""
        pass

    def get_capabilities(self) -> ModelCapabilities | None:
        return self._capabilities


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _hash_data(data: Any) -> str:
    serialized = json.dumps(data, sort_keys=True, default=str)
    return hashlib.sha256(serialized.encode()).hexdigest()[:16]


def _is_retryable(exc: Exception) -> bool:
    retryable_types = ("ConnectionError", "TimeoutError", "ServerError")
    return type(exc).__name__ in retryable_types
