"""
temir.adapters — Universal Model Adapter framework.

Provides a protocol-agnostic interface for invoking any AI model.
Each adapter translates between the universal event-driven interface
and the model's native protocol (HTTP, WebSocket, gRPC, etc.).

Usage:
    from temir.adapters import AdapterRegistry, HttpAdapter

    registry = AdapterRegistry()
    registry.register("http", HttpAdapter)

    adapter = registry.create("http", config)
    async for event in adapter.invoke(input_data, options):
        match event["type"]:
            case "started": ...
            case "chunk": ...
            case "cost_tick": ...
            case "completed": ...
"""

from .base import BaseAdapter, AdapterEvent, InvocationOptions
from .registry import AdapterRegistry, get_default_registry
from .http_adapter import HttpAdapter
from .streaming_adapter import StreamingAdapter

__all__ = [
    "BaseAdapter",
    "AdapterEvent",
    "InvocationOptions",
    "AdapterRegistry",
    "get_default_registry",
    "HttpAdapter",
    "StreamingAdapter",
]
