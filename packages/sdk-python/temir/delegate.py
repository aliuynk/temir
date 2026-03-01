"""
@delegate decorator — invoke other agents as sub-agents.

Usage:
    from temir import Agent, delegate

    @Agent(name="orchestrator", delegation_enabled=True)
    class Orchestrator:

        @delegate(helper="invoice-extractor", budget_ceiling=200)
        async def extract(self, pdf: bytes) -> dict:
            '''Extract fields from a PDF invoice.'''
            return {"invoice_pdf": pdf}

        @delegate(helper="slack-notifier", budget_ceiling=50)
        async def notify(self, channel: str, message: str) -> dict:
            '''Send a Slack notification.'''
            return {"channel": channel, "message": message}

        async def run(self, pdf: bytes) -> dict:
            # Delegates are called like normal async methods.
            # At runtime, they spawn scoped child workflows.
            fields = await self.extract(pdf)
            await self.notify("#finance", f"Invoice processed: {fields['vendor']}")
            return fields
"""

from __future__ import annotations

import functools
from typing import Any, Callable

from .types import DelegationTarget


def delegate(
    *,
    helper: str,
    version: str | None = None,
    budget_ceiling: int = 0,
    timeout_ms: int = 60000,
    await_result: bool = True,
) -> Callable:
    """
    Method decorator that marks an async method as a sub-agent delegation.

    The decorated method should return the inputs dict for the target helper.
    At runtime, the platform spawns a child workflow with a scoped token.
    During local testing, the method returns mock data.
    """

    target = DelegationTarget(
        helper_id=helper,
        version=version,
        budget_ceiling_minor=budget_ceiling,
        timeout_ms=timeout_ms,
        await_result=await_result,
    )

    def decorator(method: Callable) -> Callable:
        @functools.wraps(method)
        async def wrapper(self: Any, *args: Any, **kwargs: Any) -> Any:
            runtime = getattr(self, "_temir_runtime", None)
            if runtime is not None:
                inputs = await method(self, *args, **kwargs)
                return await runtime.delegate_to_agent(target, inputs)
            return await method(self, *args, **kwargs)

        wrapper._temir_delegate_target = helper
        wrapper._temir_delegation = target
        return wrapper

    return decorator
