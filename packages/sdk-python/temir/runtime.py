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
import os
import time
import uuid
from typing import Any

from .client import TemirClient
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


class PlatformRuntime:
    """
    Production runtime for helpers running inside Temir containers.

    Uses the injected run token to talk back to the Temir API for
    interactions, delegated runs, and scoped memory.
    """

    def __init__(
        self,
        *,
        run_id: str | None = None,
        run_token: str | None = None,
        helper_id: str | None = None,
        tenant_id: str | None = None,
        user_id: str | None = None,
        api_url: str | None = None,
        poll_interval_seconds: float = 1.0,
    ) -> None:
        self.run_id = run_id or os.environ.get("TEMIR_RUN_ID", "")
        self.run_token = run_token or os.environ.get("TEMIR_RUN_TOKEN", "")
        self.helper_id = helper_id or os.environ.get("TEMIR_HELPER_ID", "")
        self.tenant_id = tenant_id or os.environ.get("TEMIR_TENANT_ID", "")
        self.user_id = user_id or os.environ.get("TEMIR_USER_ID", "")
        self.api_url = api_url or os.environ.get("TEMIR_API_URL")
        self.poll_interval_seconds = poll_interval_seconds
        self._client = TemirClient(run_token=self.run_token, base_url=self.api_url)

        if not self.run_id:
            raise RuntimeError("TEMIR_RUN_ID is required for PlatformRuntime")
        if not self.run_token:
            raise RuntimeError("TEMIR_RUN_TOKEN is required for PlatformRuntime")
        if not self.helper_id:
            raise RuntimeError("TEMIR_HELPER_ID is required for PlatformRuntime")

    async def close(self) -> None:
        await self._client.close()

    async def run(
        self,
        agent_cls: type,
        *,
        inputs: dict[str, Any] | None = None,
    ) -> RunResult:
        start = time.monotonic()
        instance = agent_cls()
        instance._temir_runtime = self
        instance._temir_run_id = self.run_id
        instance._temir_tenant_id = self.tenant_id
        instance._temir_user_id = self.user_id
        instance._temir_session_id = self.run_id
        self._bind_memory_accessors(instance)

        try:
            run_method = getattr(instance, "run")
            result = await run_method(**(inputs or {}))
            if not isinstance(result, dict):
                result = {"output": result}
            return RunResult(
                run_id=self.run_id,
                status=RunStatus.SUCCEEDED,
                outputs=result,
                duration_ms=int((time.monotonic() - start) * 1000),
            )
        except Exception as exc:
            return RunResult(
                run_id=self.run_id,
                status=RunStatus.FAILED,
                error={"reason": type(exc).__name__, "message": str(exc)},
                duration_ms=int((time.monotonic() - start) * 1000),
            )
        finally:
            for attr_name in dir(type(instance)):
                attr = getattr(instance, attr_name, None)
                if isinstance(attr, MemoryAccessor):
                    attr._runtime = None

    def _bind_memory_accessors(self, instance: Any) -> None:
        for attr_name in dir(type(instance)):
            attr = getattr(type(instance), attr_name, None)
            if isinstance(attr, MemoryAccessor):
                accessor = MemoryAccessor(attr.namespace)
                accessor._bind_runtime(self)
                setattr(instance, attr_name, accessor)

    async def request_interaction(
        self,
        point: InteractionPoint,
        context: Any,
    ) -> Any:
        response = await self._client.request_runtime_interaction(
            self.run_id,
            interaction_name=point.name,
            prompt=point.label or point.name,
            context=context if isinstance(context, dict) else {"value": context},
            inputs_schema=[self._serialize_interaction_input(item) for item in point.inputs],
            priority=point.priority.value,
            requires_approval=point.requires_approval,
            timeout_seconds=point.timeout_seconds,
        )
        interaction_id = response["interactionId"]
        deadline = time.monotonic() + point.timeout_seconds

        while time.monotonic() < deadline:
            current = await self._client.get_runtime_interaction(self.run_id, interaction_id)
            status = current.get("status")
            if status == "responded":
                return current.get("responseData") or {}
            if status == "skipped":
                return {}
            if status == "timed_out":
                return self._resolve_interaction_timeout(point)
            await asyncio.sleep(self.poll_interval_seconds)

        await self._client.timeout_runtime_interaction(self.run_id, interaction_id)
        return self._resolve_interaction_timeout(point)

    async def delegate_to_agent(
        self,
        target: DelegationTarget,
        inputs: dict[str, Any],
    ) -> dict[str, Any]:
        created = await self._client.create_delegated_run(
            self.run_id,
            target_helper_id=target.helper_id,
            target_version=target.version,
            inputs=inputs,
            budget_ceiling_minor=target.budget_ceiling_minor,
            timeout_ms=target.timeout_ms,
            await_result=target.await_result,
        )

        if not target.await_result:
            return created

        child_run_id = created["childRunId"]
        deadline = time.monotonic() + (target.timeout_ms / 1000.0)

        while time.monotonic() < deadline:
            current = await self._client.get_delegated_run(self.run_id, child_run_id)
            status = current.get("status")
            if status == RunStatus.SUCCEEDED.value:
                outputs = current.get("outputs")
                return outputs if isinstance(outputs, dict) else {}
            if status in {
                RunStatus.FAILED.value,
                RunStatus.CANCELLED.value,
            }:
                error = current.get("error") or {}
                raise RuntimeError(
                    f"Delegated run {child_run_id} failed: {error.get('message') or status}"
                )
            await asyncio.sleep(self.poll_interval_seconds)

        raise TimeoutError(
            f"Delegated run {child_run_id} did not complete within {target.timeout_ms} ms"
        )

    async def memory_get(self, namespace: str, key: str, default: Any = None) -> Any:
        response = await self._client.runtime_memory_get(
            self.helper_id,
            namespace,
            key=key,
        )
        value = response.get("value")
        return default if value is None else value

    async def memory_set(
        self,
        namespace: str,
        key: str,
        value: Any,
        *,
        confidence: float | None = None,
    ) -> None:
        await self._client.runtime_memory_set(
            self.helper_id,
            namespace,
            key,
            value,
            confidence=confidence,
        )

    async def memory_delete(self, namespace: str, key: str) -> bool:
        response = await self._client.runtime_memory_delete(
            self.helper_id,
            namespace=namespace,
            key=key,
        )
        return bool(response.get("deleted"))

    async def memory_search(self, namespace: str, query: str, *, limit: int = 10) -> list[dict]:
        response = await self._client.runtime_memory_get(
            self.helper_id,
            namespace,
            limit=max(limit * 5, limit),
        )
        entries = response.get("entries", [])
        lowered = query.lower()
        matches = [
            entry
            for entry in entries
            if lowered in str(entry.get("key", "")).lower()
            or lowered in json.dumps(entry.get("value", ""), sort_keys=True).lower()
        ]
        return [{"key": item.get("key"), "value": item.get("value")} for item in matches[:limit]]

    async def memory_list_keys(self, namespace: str, *, prefix: str = "", limit: int = 100) -> list[str]:
        response = await self._client.runtime_memory_get(
            self.helper_id,
            namespace,
            prefix=prefix,
            limit=limit,
        )
        return [str(entry.get("key")) for entry in response.get("entries", []) if entry.get("key") is not None]

    async def memory_clear(self, namespace: str) -> int:
        existing = await self._client.runtime_memory_get(self.helper_id, namespace, limit=1000)
        response = await self._client.runtime_memory_delete(
            self.helper_id,
            namespace=namespace,
        )
        return int(response.get("deletedCount", len(existing.get("entries", []))))

    def _resolve_interaction_timeout(self, point: InteractionPoint) -> Any:
        if point.timeout_action.value == "skip":
            return {}
        if point.timeout_action.value in {"use_defaults", "auto_approve"}:
            return self._build_default_interaction_data(point)
        raise TimeoutError(f"Interaction '{point.name}' timed out")

    def _build_default_interaction_data(self, point: InteractionPoint) -> dict[str, Any]:
        data: dict[str, Any] = {}
        for item in point.inputs:
            if item.default is not None:
                data[item.name] = item.default
                continue
            if point.timeout_action.value == "auto_approve" and item.type == "boolean":
                normalized = item.name.lower()
                if normalized == "approved" or normalized.endswith("_approved"):
                    data[item.name] = True
                    continue
            if item.required:
                raise TimeoutError(
                    f"Interaction '{point.name}' timed out without defaults for '{item.name}'"
                )
        return data

    def _serialize_interaction_input(self, item: Any) -> dict[str, Any]:
        payload = {
            "name": item.name,
            "type": item.type,
            "required": item.required,
        }
        if item.label is not None:
            payload["label"] = item.label
        if item.description is not None:
            payload["description"] = item.description
        if item.options is not None:
            payload["options"] = item.options
        if item.default is not None:
            payload["default"] = item.default
        return payload
