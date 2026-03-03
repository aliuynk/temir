"""
LLM provider abstraction — unified interface across model providers.

Each provider implements the same async interface. The LLM class is the
public entry point that delegates to the correct provider based on the
provider name and model string.
"""

from __future__ import annotations

import os
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Literal, Sequence


@dataclass
class Message:
    role: Literal["system", "user", "assistant", "tool"]
    content: str
    name: str | None = None
    tool_call_id: str | None = None
    tool_calls: list[ToolCall] | None = None

    @staticmethod
    def system(content: str) -> Message:
        return Message(role="system", content=content)

    @staticmethod
    def user(content: str) -> Message:
        return Message(role="user", content=content)

    @staticmethod
    def assistant(content: str, *, tool_calls: list[ToolCall] | None = None) -> Message:
        return Message(role="assistant", content=content, tool_calls=tool_calls)

    @staticmethod
    def tool(content: str, *, tool_call_id: str, name: str | None = None) -> Message:
        return Message(role="tool", content=content, tool_call_id=tool_call_id, name=name)


@dataclass
class ToolParameter:
    name: str
    type: str = "string"
    description: str = ""
    required: bool = True
    enum: list[str] | None = None


@dataclass
class ToolDefinition:
    name: str
    description: str
    parameters: list[ToolParameter] = field(default_factory=list)

    def to_openai_schema(self) -> dict[str, Any]:
        properties: dict[str, Any] = {}
        required: list[str] = []
        for p in self.parameters:
            prop: dict[str, Any] = {"type": p.type, "description": p.description}
            if p.enum:
                prop["enum"] = p.enum
            properties[p.name] = prop
            if p.required:
                required.append(p.name)

        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": {
                    "type": "object",
                    "properties": properties,
                    "required": required,
                },
            },
        }


@dataclass
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any]


@dataclass
class LLMResponse:
    content: str
    tool_calls: list[ToolCall] = field(default_factory=list)
    model: str = ""
    provider: str = ""
    usage: dict[str, int] = field(default_factory=dict)
    finish_reason: str = ""
    raw: Any = None

    @property
    def has_tool_calls(self) -> bool:
        return len(self.tool_calls) > 0


class LLMProvider(ABC):
    """Abstract base class for LLM providers."""

    provider_name: str = ""

    @abstractmethod
    async def complete(
        self,
        messages: Sequence[Message],
        *,
        model: str,
        temperature: float = 0.7,
        max_tokens: int = 4096,
        tools: Sequence[ToolDefinition] | None = None,
        tool_choice: str | None = None,
        stop: Sequence[str] | None = None,
    ) -> LLMResponse:
        ...

    @abstractmethod
    async def close(self) -> None:
        ...


class LLM:
    """
    Unified LLM client. Resolves the provider and delegates calls.

    Usage:
        llm = LLM(provider="openai", model="gpt-4o")
        response = await llm.complete([Message.user("Hello")])

        # Or let the user choose:
        llm = LLM(provider=user_preference, model=user_model)
    """

    def __init__(
        self,
        *,
        provider: str = "openai",
        model: str | None = None,
        api_key: str | None = None,
        base_url: str | None = None,
        **kwargs: Any,
    ) -> None:
        from .registry import get_provider

        provider_cls = get_provider(provider)
        self._provider_name = provider
        self._model = model or self._default_model(provider)
        self._instance = provider_cls(
            api_key=api_key,
            base_url=base_url,
            **kwargs,
        )

    async def complete(
        self,
        messages: Sequence[Message],
        *,
        temperature: float = 0.7,
        max_tokens: int = 4096,
        tools: Sequence[ToolDefinition] | None = None,
        tool_choice: str | None = None,
        stop: Sequence[str] | None = None,
    ) -> LLMResponse:
        response = await self._instance.complete(
            messages,
            model=self._model,
            temperature=temperature,
            max_tokens=max_tokens,
            tools=tools,
            tool_choice=tool_choice,
            stop=stop,
        )
        response.provider = self._provider_name
        return response

    async def close(self) -> None:
        await self._instance.close()

    async def __aenter__(self) -> LLM:
        return self

    async def __aexit__(self, *args: Any) -> None:
        await self.close()

    @staticmethod
    def _default_model(provider: str) -> str:
        defaults = {
            "openai": "gpt-4o",
            "anthropic": "claude-sonnet-4-20250514",
            "gemini": "gemini-2.0-flash",
            "kimi": "moonshot-v1-auto",
            "deepseek": "deepseek-chat",
        }
        return defaults.get(provider, "gpt-4o")
