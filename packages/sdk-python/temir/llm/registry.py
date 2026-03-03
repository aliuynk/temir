"""
Provider registry — maps provider names to implementations.

Providers are registered at import time. Custom providers can be added
at runtime via register_provider().
"""

from __future__ import annotations

from typing import Any

from .provider import LLMProvider

_registry: dict[str, type[LLMProvider]] = {}


def register_provider(name: str, cls: type[LLMProvider]) -> None:
    """Register a custom LLM provider."""
    _registry[name] = cls


def get_provider(name: str) -> type[LLMProvider]:
    """Get a provider class by name."""
    _ensure_builtins()
    cls = _registry.get(name)
    if cls is None:
        available = ", ".join(sorted(_registry.keys()))
        raise ValueError(f"Unknown LLM provider: '{name}'. Available: {available}")
    return cls


def list_providers() -> list[str]:
    """List all registered provider names."""
    _ensure_builtins()
    return sorted(_registry.keys())


_builtins_loaded = False


def _ensure_builtins() -> None:
    global _builtins_loaded
    if _builtins_loaded:
        return
    _builtins_loaded = True

    from .providers import (
        AnthropicProvider,
        DeepSeekProvider,
        GeminiProvider,
        KimiProvider,
        OpenAIProvider,
    )

    _registry.setdefault("openai", OpenAIProvider)
    _registry.setdefault("anthropic", AnthropicProvider)
    _registry.setdefault("gemini", GeminiProvider)
    _registry.setdefault("kimi", KimiProvider)
    _registry.setdefault("deepseek", DeepSeekProvider)
