"""
Concrete LLM provider implementations.

All providers follow the same interface. OpenAI-compatible providers
(Kimi, DeepSeek, Together, etc.) reuse the OpenAI implementation with
a different base URL and default model.
"""

from __future__ import annotations

import json
import os
from typing import Any, Sequence

import httpx

from .provider import (
    LLMProvider,
    LLMResponse,
    Message,
    ToolCall,
    ToolDefinition,
)


class OpenAIProvider(LLMProvider):
    """OpenAI and OpenAI-compatible API provider."""

    provider_name = "openai"

    def __init__(
        self,
        *,
        api_key: str | None = None,
        base_url: str | None = None,
        **kwargs: Any,
    ) -> None:
        self._api_key = api_key or os.environ.get("OPENAI_API_KEY", "")
        self._base_url = (base_url or "https://api.openai.com/v1").rstrip("/")
        self._client = httpx.AsyncClient(
            base_url=self._base_url,
            timeout=120,
            headers={
                "Authorization": f"Bearer {self._api_key}",
                "Content-Type": "application/json",
            },
        )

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
        payload: dict[str, Any] = {
            "model": model,
            "messages": [self._format_message(m) for m in messages],
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if tools:
            payload["tools"] = [t.to_openai_schema() for t in tools]
            if tool_choice:
                payload["tool_choice"] = tool_choice
        if stop:
            payload["stop"] = list(stop)

        resp = await self._client.post("/chat/completions", json=payload)
        resp.raise_for_status()
        data = resp.json()

        choice = data["choices"][0]
        message = choice["message"]

        tool_calls: list[ToolCall] = []
        if message.get("tool_calls"):
            for tc in message["tool_calls"]:
                args = tc["function"].get("arguments", "{}")
                parsed_args = json.loads(args) if isinstance(args, str) else args
                tool_calls.append(ToolCall(
                    id=tc["id"],
                    name=tc["function"]["name"],
                    arguments=parsed_args,
                ))

        return LLMResponse(
            content=message.get("content") or "",
            tool_calls=tool_calls,
            model=data.get("model", model),
            usage=data.get("usage", {}),
            finish_reason=choice.get("finish_reason", ""),
            raw=data,
        )

    def _format_message(self, msg: Message) -> dict[str, Any]:
        d: dict[str, Any] = {"role": msg.role, "content": msg.content}
        if msg.name:
            d["name"] = msg.name
        if msg.tool_call_id:
            d["tool_call_id"] = msg.tool_call_id
        if msg.tool_calls:
            d["tool_calls"] = [
                {
                    "id": tc.id,
                    "type": "function",
                    "function": {
                        "name": tc.name,
                        "arguments": json.dumps(tc.arguments),
                    },
                }
                for tc in msg.tool_calls
            ]
        return d

    async def close(self) -> None:
        await self._client.aclose()


class AnthropicProvider(LLMProvider):
    """Anthropic Claude API provider."""

    provider_name = "anthropic"

    def __init__(
        self,
        *,
        api_key: str | None = None,
        base_url: str | None = None,
        **kwargs: Any,
    ) -> None:
        self._api_key = api_key or os.environ.get("ANTHROPIC_API_KEY", "")
        self._base_url = (base_url or "https://api.anthropic.com").rstrip("/")
        self._client = httpx.AsyncClient(
            base_url=self._base_url,
            timeout=120,
            headers={
                "x-api-key": self._api_key,
                "Content-Type": "application/json",
                "anthropic-version": "2023-06-01",
            },
        )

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
        system_msg = ""
        filtered: list[dict[str, Any]] = []
        for m in messages:
            if m.role == "system":
                system_msg = m.content
            elif m.role == "tool":
                filtered.append({
                    "role": "user",
                    "content": [{"type": "tool_result", "tool_use_id": m.tool_call_id, "content": m.content}],
                })
            else:
                filtered.append({"role": m.role, "content": m.content})

        payload: dict[str, Any] = {
            "model": model,
            "messages": filtered,
            "max_tokens": max_tokens,
            "temperature": temperature,
        }
        if system_msg:
            payload["system"] = system_msg
        if tools:
            payload["tools"] = [self._format_tool(t) for t in tools]
            if tool_choice:
                payload["tool_choice"] = {"type": tool_choice}
        if stop:
            payload["stop_sequences"] = list(stop)

        resp = await self._client.post("/v1/messages", json=payload)
        resp.raise_for_status()
        data = resp.json()

        content_parts = data.get("content", [])
        text_parts: list[str] = []
        tool_calls: list[ToolCall] = []

        for block in content_parts:
            if block["type"] == "text":
                text_parts.append(block["text"])
            elif block["type"] == "tool_use":
                tool_calls.append(ToolCall(
                    id=block["id"],
                    name=block["name"],
                    arguments=block.get("input", {}),
                ))

        return LLMResponse(
            content="\n".join(text_parts),
            tool_calls=tool_calls,
            model=data.get("model", model),
            usage={
                "prompt_tokens": data.get("usage", {}).get("input_tokens", 0),
                "completion_tokens": data.get("usage", {}).get("output_tokens", 0),
            },
            finish_reason=data.get("stop_reason", ""),
            raw=data,
        )

    def _format_tool(self, tool: ToolDefinition) -> dict[str, Any]:
        properties: dict[str, Any] = {}
        required: list[str] = []
        for p in tool.parameters:
            prop: dict[str, Any] = {"type": p.type, "description": p.description}
            if p.enum:
                prop["enum"] = p.enum
            properties[p.name] = prop
            if p.required:
                required.append(p.name)

        return {
            "name": tool.name,
            "description": tool.description,
            "input_schema": {
                "type": "object",
                "properties": properties,
                "required": required,
            },
        }

    async def close(self) -> None:
        await self._client.aclose()


class GeminiProvider(LLMProvider):
    """Google Gemini API provider."""

    provider_name = "gemini"

    def __init__(
        self,
        *,
        api_key: str | None = None,
        base_url: str | None = None,
        **kwargs: Any,
    ) -> None:
        self._api_key = api_key or os.environ.get("GEMINI_API_KEY", "") or os.environ.get("GOOGLE_API_KEY", "")
        self._base_url = (base_url or "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
        self._client = httpx.AsyncClient(timeout=120)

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
        system_instruction = None
        contents: list[dict[str, Any]] = []

        for m in messages:
            if m.role == "system":
                system_instruction = {"parts": [{"text": m.content}]}
            elif m.role == "tool":
                contents.append({
                    "role": "function",
                    "parts": [{"functionResponse": {"name": m.name or "", "response": {"result": m.content}}}],
                })
            else:
                role = "model" if m.role == "assistant" else "user"
                contents.append({"role": role, "parts": [{"text": m.content}]})

        payload: dict[str, Any] = {
            "contents": contents,
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        }
        if system_instruction:
            payload["systemInstruction"] = system_instruction
        if tools:
            payload["tools"] = [{"functionDeclarations": [self._format_tool(t) for t in tools]}]
        if stop:
            payload["generationConfig"]["stopSequences"] = list(stop)

        url = f"{self._base_url}/models/{model}:generateContent?key={self._api_key}"
        resp = await self._client.post(url, json=payload)
        resp.raise_for_status()
        data = resp.json()

        candidates = data.get("candidates", [{}])
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []

        text_parts: list[str] = []
        tool_calls: list[ToolCall] = []

        for part in parts:
            if "text" in part:
                text_parts.append(part["text"])
            elif "functionCall" in part:
                fc = part["functionCall"]
                tool_calls.append(ToolCall(
                    id=f"call_{fc['name']}",
                    name=fc["name"],
                    arguments=fc.get("args", {}),
                ))

        usage_meta = data.get("usageMetadata", {})

        return LLMResponse(
            content="\n".join(text_parts),
            tool_calls=tool_calls,
            model=model,
            usage={
                "prompt_tokens": usage_meta.get("promptTokenCount", 0),
                "completion_tokens": usage_meta.get("candidatesTokenCount", 0),
            },
            finish_reason=candidates[0].get("finishReason", "") if candidates else "",
            raw=data,
        )

    def _format_tool(self, tool: ToolDefinition) -> dict[str, Any]:
        properties: dict[str, Any] = {}
        required: list[str] = []
        for p in tool.parameters:
            prop: dict[str, Any] = {"type": p.type.upper(), "description": p.description}
            if p.enum:
                prop["enum"] = p.enum
            properties[p.name] = prop
            if p.required:
                required.append(p.name)

        return {
            "name": tool.name,
            "description": tool.description,
            "parameters": {
                "type": "OBJECT",
                "properties": properties,
                "required": required,
            },
        }

    async def close(self) -> None:
        await self._client.aclose()


class KimiProvider(OpenAIProvider):
    """Moonshot Kimi — OpenAI-compatible API."""

    provider_name = "kimi"

    def __init__(self, *, api_key: str | None = None, base_url: str | None = None, **kwargs: Any) -> None:
        super().__init__(
            api_key=api_key or os.environ.get("KIMI_API_KEY", "") or os.environ.get("MOONSHOT_API_KEY", ""),
            base_url=base_url or "https://api.moonshot.cn/v1",
            **kwargs,
        )


class DeepSeekProvider(OpenAIProvider):
    """DeepSeek — OpenAI-compatible API."""

    provider_name = "deepseek"

    def __init__(self, *, api_key: str | None = None, base_url: str | None = None, **kwargs: Any) -> None:
        super().__init__(
            api_key=api_key or os.environ.get("DEEPSEEK_API_KEY", ""),
            base_url=base_url or "https://api.deepseek.com",
            **kwargs,
        )
