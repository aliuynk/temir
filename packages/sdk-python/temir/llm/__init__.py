"""
temir.llm — Multi-provider LLM abstraction.

Supports OpenAI, Anthropic Claude, Google Gemini, Moonshot Kimi, and any
OpenAI-compatible endpoint. Provider selection is driven by user preference
or tenant configuration.

Usage:
    from temir.llm import LLM, Message

    llm = LLM(provider="openai", model="gpt-4o")
    response = await llm.complete([
        Message.system("You are a helpful assistant."),
        Message.user("Summarize this document."),
    ])
    print(response.content)
"""

from .provider import (
    LLM,
    LLMProvider,
    LLMResponse,
    Message,
    ToolCall,
    ToolDefinition,
    ToolParameter,
)
from .registry import get_provider, list_providers, register_provider

__all__ = [
    "LLM",
    "LLMProvider",
    "LLMResponse",
    "Message",
    "ToolCall",
    "ToolDefinition",
    "ToolParameter",
    "get_provider",
    "list_providers",
    "register_provider",
]
