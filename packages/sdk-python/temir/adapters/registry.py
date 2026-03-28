"""
Adapter registry — maps adapter types to their implementations.

The registry allows dynamic registration of adapter classes and
creates configured adapter instances on demand.
"""

from __future__ import annotations

import logging
from typing import Type

from ..types import AdapterConfig, ModelCapabilities
from .base import BaseAdapter

logger = logging.getLogger("temir.adapters.registry")

_default_registry: AdapterRegistry | None = None


class AdapterRegistry:
    """Registry of adapter implementations keyed by adapter type."""

    def __init__(self) -> None:
        self._adapters: dict[str, Type[BaseAdapter]] = {}

    def register(self, adapter_type: str, adapter_class: Type[BaseAdapter]) -> None:
        """Register an adapter class for a given adapter type."""
        self._adapters[adapter_type] = adapter_class
        logger.debug("Registered adapter: %s -> %s", adapter_type, adapter_class.__name__)

    def create(
        self,
        adapter_type: str,
        config: AdapterConfig,
        capabilities: ModelCapabilities | None = None,
    ) -> BaseAdapter:
        """Create an adapter instance for the given type and configuration."""
        cls = self._adapters.get(adapter_type)
        if cls is None:
            available = ", ".join(sorted(self._adapters.keys()))
            raise ValueError(
                f"No adapter registered for type '{adapter_type}'. "
                f"Available: {available or '(none)'}"
            )
        return cls(config, capabilities)

    def has(self, adapter_type: str) -> bool:
        return adapter_type in self._adapters

    def list_types(self) -> list[str]:
        return sorted(self._adapters.keys())


def get_default_registry() -> AdapterRegistry:
    """
    Get the default adapter registry with built-in adapters pre-registered.

    Uses lazy initialization — adapters are registered on first access.
    """
    global _default_registry
    if _default_registry is None:
        _default_registry = AdapterRegistry()
        _register_builtin_adapters(_default_registry)
    return _default_registry


def _register_builtin_adapters(registry: AdapterRegistry) -> None:
    """Register all built-in adapter types."""
    from .http_adapter import HttpAdapter
    from .streaming_adapter import StreamingAdapter

    registry.register("http", HttpAdapter)
    registry.register("streaming", StreamingAdapter)
