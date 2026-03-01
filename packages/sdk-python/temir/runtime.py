"""
Agent runtime — executes agents locally or connects to the platform.

The runtime is the bridge between the decorator-based agent definition and
the actual execution environment (local testing or Temir platform).

Usage:
    from temir.runtime import LocalRuntime

    # Local testing (no platform connection needed)
    runtime = LocalRuntime()
    result = await runtime.run(MyAgent, inputs={"invoice_pdf": b"..."})
"""

from __future__ import annotations

import asyncio
import inspect
import json
import logging
import time
import uuid
from typing import Any

from .memory import MemoryAccessor
from .types import (
    DelegationTarget,
    InteractionPoint,
    InteractionRequest,
    InteractionResponse,
    MemoryScope,
    RunResult,
    RunStatus,
)

logger = logging.getLogger("temir")


class LocalRuntime:
    """
    Local runtime for testing agents without a platform connection.

    Interactions are resolved via callbacks or auto-approved.
    Memory uses in-process dicts. Delegation returns mock results.
    """

    def __init__(
        self,
        *,
        auto_approve_interactions: bool = True,
        interaction_handler: Any | None = None,
        delegation_handler: Any | None = None,
    ) -> None:
        self.auto_approve = auto_approve_interactions
        self.interaction_handler = interaction_handler
        self.delegation_handler = delegation_handler
        self._memory: dict[str, dict[str, Any]] = {}
        self._interactions_log: list[dict] = []
        self._delegations_log: list[dict] = []

    async def run(
        self,
        agent_cls: type,
        *,
        inputs: dict[str, Any] | None = None,
        tenant_id: str = "test_tenant",
        user_id: str = "test_user",
        session_id: str | None = None,
    ) -> RunResult:
        """Execute an agent locally."""
        run_id = f"run_{uuid.uuid4().hex[:12]}"
        start = time.monotonic()

        instance = agent_cls()
        instance._temir_runtime = self
        instance._temir_run_id = run_id
        instance._temir_tenant_id = tenant_id
        instance._temir_user_id = user_id
        instance._temir_session_id = session_id or f"sess_{uuid.uuid4().hex[:8]}"

        self._bind_memory_accessors(instance)

        try:
            run_method = getattr(instance, "run")
            if inputs:
                result = await run_method(**inputs)
            else:
                result = await run_method()

            duration_ms = int((time.monotonic() - start) * 1000)

            if not isinstance(result, dict):
                result = {"output": result}

            return RunResult(
                run_id=run_id,
                status=RunStatus.SUCCEEDED,
                outputs=result,
                duration_ms=duration_ms,
            )
        except Exception as exc:
            duration_ms = int((time.monotonic() - start) * 1000)
            return RunResult(
                run_id=run_id,
                status=RunStatus.FAILED,
                error={"reason": type(exc).__name__, "message": str(exc)},
                duration_ms=duration_ms,
            )

    def _bind_memory_accessors(self, instance: Any) -> None:
        """Bind memory accessors to the runtime."""
        for attr_name in dir(type(instance)):
            attr = getattr(type(instance), attr_name, None)
            if isinstance(attr, MemoryAccessor):
                accessor = MemoryAccessor(attr.namespace)
                accessor._runtime = None
                ns_key = attr.namespace.name
                if ns_key not in self._memory:
                    self._memory[ns_key] = {}
                accessor._local_store = self._memory[ns_key]
                setattr(instance, attr_name, accessor)

    async def request_interaction(
        self,
        point: InteractionPoint,
        context: Any,
    ) -> Any:
        """Handle an interaction request during local execution."""
        interaction_id = f"int_{uuid.uuid4().hex[:12]}"

        request = {
            "interaction_id": interaction_id,
            "name": point.name,
            "prompt": point.label or point.name,
            "context": context,
            "timeout": point.timeout_seconds,
            "responder": point.responder.value,
            "priority": point.priority.value,
        }
        self._interactions_log.append(request)

        logger.info(
            "[LOCAL] Interaction requested: %s — %s",
            point.name,
            point.label,
        )

        if self.interaction_handler:
            response = await self.interaction_handler(request)
            return response

        if self.auto_approve:
            logger.info("[LOCAL] Auto-approving interaction: %s", point.name)
            if isinstance(context, dict):
                return context
            return {"approved": True}

        raise RuntimeError(
            f"Interaction '{point.name}' requested but no handler configured "
            f"and auto_approve is disabled"
        )

    async def delegate_to_agent(
        self,
        target: DelegationTarget,
        inputs: dict[str, Any],
    ) -> dict[str, Any]:
        """Handle a delegation request during local execution."""
        delegation_id = f"del_{uuid.uuid4().hex[:12]}"

        request = {
            "delegation_id": delegation_id,
            "target": target.helper_id,
            "version": target.version,
            "inputs": inputs,
            "budget_ceiling": target.budget_ceiling_minor,
        }
        self._delegations_log.append(request)

        logger.info(
            "[LOCAL] Delegation to %s (budget: %d minor)",
            target.helper_id,
            target.budget_ceiling_minor,
        )

        if self.delegation_handler:
            return await self.delegation_handler(request)

        return {
            "_mock": True,
            "_delegated_to": target.helper_id,
            "_inputs": inputs,
            "status": "succeeded",
        }

    async def memory_get(self, namespace: str, key: str, default: Any = None) -> Any:
        return self._memory.get(namespace, {}).get(key, default)

    async def memory_set(
        self,
        namespace: str,
        key: str,
        value: Any,
        *,
        confidence: float | None = None,
    ) -> None:
        if namespace not in self._memory:
            self._memory[namespace] = {}
        self._memory[namespace][key] = value

    async def memory_delete(self, namespace: str, key: str) -> bool:
        if namespace in self._memory:
            return self._memory[namespace].pop(key, None) is not None
        return False

    async def memory_search(self, namespace: str, query: str, *, limit: int = 10) -> list[dict]:
        store = self._memory.get(namespace, {})
        matches = [
            {"key": k, "value": v}
            for k, v in store.items()
            if query.lower() in k.lower() or query.lower() in str(v).lower()
        ]
        return matches[:limit]

    async def memory_list_keys(self, namespace: str, *, prefix: str = "", limit: int = 100) -> list[str]:
        store = self._memory.get(namespace, {})
        return [k for k in store if k.startswith(prefix)][:limit]

    async def memory_clear(self, namespace: str) -> int:
        store = self._memory.get(namespace, {})
        count = len(store)
        store.clear()
        return count
