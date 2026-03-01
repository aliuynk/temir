"""
@interaction decorator — declare mid-run interaction points.

Usage:
    from temir import Agent, interaction

    @Agent(name="my-agent")
    class MyAgent:

        @interaction(trigger="on_ambiguity", timeout=300, responder="human")
        async def confirm_vendor(self, candidates: list[dict]) -> str:
            '''Which vendor matches this invoice?'''
            # Return input schema for the interaction UI.
            # At runtime, this method is called to build the interaction request.
            # The return value populates dynamic options.
            return {"type": "enum", "options": candidates}

        async def run(self, invoice: bytes) -> dict:
            ...
            # When the agent hits ambiguity:
            vendor = await self.confirm_vendor(candidates)
            # ^ This pauses the workflow and waits for human/agent response.
"""

from __future__ import annotations

import functools
import inspect
from typing import Any, Callable, Sequence

from .types import (
    InteractionInput,
    InteractionPoint,
    InteractionTrigger,
    Priority,
    Responder,
    TimeoutAction,
)


def interaction(
    *,
    trigger: str | InteractionTrigger = InteractionTrigger.ALWAYS,
    condition_expr: str | None = None,
    timeout: int = 300,
    timeout_action: str | TimeoutAction = TimeoutAction.FAIL,
    responder: str | Responder = Responder.ANY,
    priority: str | Priority = Priority.NORMAL,
    requires_approval: bool = False,
    inputs: Sequence[InteractionInput | dict] | None = None,
    label: str | None = None,
    description: str | None = None,
) -> Callable:
    """
    Method decorator that declares a mid-run interaction point.

    The decorated method is called at runtime to build the interaction request.
    During local testing, it returns mock data immediately.
    During platform execution, it pauses the Temporal workflow and waits for
    a response signal (from a human via UI, or from another agent via API).
    """

    def decorator(method: Callable) -> Callable:
        method_name = method.__name__
        method_doc = method.__doc__ or ""

        resolved_trigger = (
            InteractionTrigger(trigger) if isinstance(trigger, str) else trigger
        )
        resolved_timeout_action = (
            TimeoutAction(timeout_action) if isinstance(timeout_action, str) else timeout_action
        )
        resolved_responder = (
            Responder(responder) if isinstance(responder, str) else responder
        )
        resolved_priority = (
            Priority(priority) if isinstance(priority, str) else priority
        )

        # Build interaction inputs from method signature if not explicitly provided
        resolved_inputs: list[InteractionInput]
        if inputs is not None:
            resolved_inputs = [
                inp if isinstance(inp, InteractionInput) else InteractionInput(**inp)
                for inp in inputs
            ]
        else:
            resolved_inputs = _infer_inputs_from_signature(method)

        point = InteractionPoint(
            name=method_name,
            label=label or method_name.replace("_", " ").title(),
            description=description or method_doc.strip(),
            trigger=resolved_trigger,
            condition_expr=condition_expr,
            inputs=resolved_inputs,
            timeout_seconds=timeout,
            timeout_action=resolved_timeout_action,
            responder=resolved_responder,
            priority=resolved_priority,
            requires_approval=requires_approval,
        )

        @functools.wraps(method)
        async def wrapper(self: Any, *args: Any, **kwargs: Any) -> Any:
            runtime = getattr(self, "_temir_runtime", None)
            if runtime is not None:
                context = await method(self, *args, **kwargs)
                return await runtime.request_interaction(point, context)
            return await method(self, *args, **kwargs)

        wrapper._temir_interaction = point
        return wrapper

    return decorator


def _infer_inputs_from_signature(method: Callable) -> list[InteractionInput]:
    """Infer interaction inputs from the method's parameter annotations."""
    sig = inspect.signature(method)
    inputs: list[InteractionInput] = []
    for param_name, param in sig.parameters.items():
        if param_name == "self":
            continue
        input_type = "string"
        if param.annotation is not inspect.Parameter.empty:
            ann = param.annotation
            if ann in (bool,):
                input_type = "boolean"
            elif ann in (int, float):
                input_type = "string"
            elif ann in (dict, list):
                input_type = "json"
            elif hasattr(ann, "__origin__") and ann.__origin__ is list:
                input_type = "json"
        inputs.append(InteractionInput(
            name=param_name,
            type=input_type,
            required=param.default is inspect.Parameter.empty,
        ))
    return inputs
