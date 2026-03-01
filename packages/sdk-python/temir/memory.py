"""
Memory descriptor and namespace — scoped, persistent context across runs.

Usage:
    from temir import Agent, memory

    @Agent(name="my-agent", feedback_enabled=True)
    class MyAgent:
        # Declare a memory namespace as a class field
        vendor_cache = memory(scope="tenant", namespace="vendor-mappings", max_entries=500)
        user_prefs = memory(scope="user", namespace="preferences", ttl=7776000)

        async def run(self, input: str) -> dict:
            # Read from memory
            cached = await self.vendor_cache.get("acme-corp")

            # Write to memory
            await self.vendor_cache.set("acme-corp", {"vendor_id": "v_123"})

            # Semantic search across memory
            relevant = await self.vendor_cache.search("invoice vendor near ACME", limit=5)

            return {"result": "..."}
"""

from __future__ import annotations

from typing import Any, Sequence

from .types import MemoryNamespace, MemoryScope


def memory(
    *,
    scope: str | MemoryScope = MemoryScope.TENANT,
    namespace: str = "",
    description: str | None = None,
    max_entries: int = 1000,
    ttl: int = 0,
) -> MemoryAccessor:
    """
    Create a memory namespace accessor.

    Use as a class field in an @Agent-decorated class. At runtime, the
    accessor provides get/set/search/delete operations against the
    platform's memory store (or local store during testing).
    """
    resolved_scope = MemoryScope(scope) if isinstance(scope, str) else scope

    ns = MemoryNamespace(
        name=namespace,
        scope=resolved_scope,
        description=description,
        max_entries=max_entries,
        ttl_seconds=ttl,
    )

    accessor = MemoryAccessor(ns)
    accessor._temir_memory = ns
    return accessor


class MemoryAccessor:
    """
    Runtime accessor for a memory namespace.

    During platform execution, operations are forwarded to the Temir API.
    During local testing, an in-memory dict is used.
    """

    def __init__(self, namespace: MemoryNamespace) -> None:
        self.namespace = namespace
        self._local_store: dict[str, Any] = {}
        self._runtime: Any = None

    def _bind_runtime(self, runtime: Any) -> None:
        self._runtime = runtime

    async def get(self, key: str, default: Any = None) -> Any:
        """Retrieve a value by key."""
        if self._runtime:
            return await self._runtime.memory_get(self.namespace.name, key, default)
        return self._local_store.get(key, default)

    async def set(self, key: str, value: Any, *, confidence: float | None = None) -> None:
        """Store a value. Optionally include a confidence score for adaptive behavior."""
        if self._runtime:
            await self._runtime.memory_set(self.namespace.name, key, value, confidence=confidence)
        else:
            self._local_store[key] = value

    async def delete(self, key: str) -> bool:
        """Delete a value by key."""
        if self._runtime:
            return await self._runtime.memory_delete(self.namespace.name, key)
        return self._local_store.pop(key, None) is not None

    async def search(self, query: str, *, limit: int = 10) -> list[dict[str, Any]]:
        """Semantic search across memory entries."""
        if self._runtime:
            return await self._runtime.memory_search(self.namespace.name, query, limit=limit)
        keys = [k for k in self._local_store if query.lower() in k.lower()]
        return [{"key": k, "value": self._local_store[k]} for k in keys[:limit]]

    async def list_keys(self, *, prefix: str = "", limit: int = 100) -> list[str]:
        """List keys in this namespace."""
        if self._runtime:
            return await self._runtime.memory_list_keys(self.namespace.name, prefix=prefix, limit=limit)
        return [k for k in self._local_store if k.startswith(prefix)][:limit]

    async def clear(self) -> int:
        """Clear all entries in this namespace."""
        if self._runtime:
            return await self._runtime.memory_clear(self.namespace.name)
        count = len(self._local_store)
        self._local_store.clear()
        return count
