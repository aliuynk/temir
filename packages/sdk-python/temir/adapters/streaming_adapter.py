"""
Streaming Adapter — for models that stream their output.

Handles LLMs and progressive generators that deliver output via
Server-Sent Events (SSE) or streaming HTTP responses.

Covers: OpenAI Chat Completions (stream=true), Anthropic Messages,
Google Gemini, and any model that uses SSE or chunked transfer encoding.

Supports:
- Token-by-token text streaming
- Progressive image generation (low-res → high-res)
- Real-time cost tracking (per-token pricing)
- Cancellation mid-stream
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any, AsyncIterator

from ..types import AdapterConfig, AdapterType, ModelCapabilities
from .base import AdapterEvent, BaseAdapter, CostTracker, InvocationOptions, _now_iso

logger = logging.getLogger("temir.adapters.streaming")

try:
    import httpx
    HAS_HTTPX = True
except ImportError:
    HAS_HTTPX = False


class StreamingAdapter(BaseAdapter):
    """
    Adapter for streaming API models (SSE, chunked HTTP).

    Connects to the model endpoint and reads the response as a stream
    of events. Each chunk is emitted as an AdapterEvent, allowing the
    orchestrator and render engine to present progressive output.
    """

    def __init__(self, config: AdapterConfig, capabilities: ModelCapabilities | None = None):
        super().__init__(config, capabilities)
        if config.type != AdapterType.STREAMING:
            raise ValueError(f"StreamingAdapter requires type 'streaming', got '{config.type}'")

    async def _invoke(
        self,
        input_data: dict[str, Any],
        options: InvocationOptions,
        tracker: CostTracker,
    ) -> AsyncIterator[AdapterEvent]:
        endpoint = self._config.endpoint
        if not endpoint:
            raise ValueError("Streaming adapter requires an endpoint URL")

        request_body = self._build_request(input_data)
        headers = self._build_headers()
        timeout_s = (options.timeout_ms or self._config.timeout_ms) / 1000

        if HAS_HTTPX:
            async for event in self._stream_httpx(endpoint, request_body, headers, timeout_s, tracker):
                yield event
        else:
            async for event in self._stream_mock(input_data, tracker):
                yield event

    async def _stream_httpx(
        self,
        endpoint: str,
        body: dict[str, Any],
        headers: dict[str, str],
        timeout_s: float,
        tracker: CostTracker,
    ) -> AsyncIterator[AdapterEvent]:
        """Stream response using httpx."""
        import httpx as _httpx

        assembled_text = ""
        sequence = 0
        input_tokens = 0
        output_tokens = 0

        async with _httpx.AsyncClient(timeout=timeout_s) as client:
            async with client.stream("POST", endpoint, json=body, headers=headers) as response:
                response.raise_for_status()

                async for line in response.aiter_lines():
                    if self._cancelled:
                        break

                    if not line.startswith("data: "):
                        continue

                    data_str = line[6:]
                    if data_str.strip() == "[DONE]":
                        break

                    try:
                        chunk_data = json.loads(data_str)
                    except json.JSONDecodeError:
                        continue

                    text_delta = self._extract_text_delta(chunk_data)
                    if text_delta:
                        assembled_text += text_delta
                        output_tokens += _estimate_tokens(text_delta)

                        yield {
                            "type": "chunk",
                            "timestamp": _now_iso(),
                            "data": text_delta,
                            "content_type": "text/plain",
                            "sequence": sequence,
                            "is_final": False,
                        }
                        sequence += 1

                    usage = self._extract_usage(chunk_data)
                    if usage:
                        input_tokens = usage.get("prompt_tokens", input_tokens)
                        output_tokens = usage.get("completion_tokens", output_tokens)

                        cost = self._compute_token_cost(input_tokens, output_tokens)
                        if cost > 0:
                            yield tracker.tick(
                                cost - tracker.cumulative_minor,
                                resource="tokens",
                                quantity=output_tokens,
                            )

        if assembled_text:
            final_cost = self._compute_token_cost(input_tokens, output_tokens)
            if final_cost > tracker.cumulative_minor:
                yield tracker.tick(
                    final_cost - tracker.cumulative_minor,
                    resource="tokens_output",
                    quantity=output_tokens,
                )

            yield {
                "type": "completed",
                "timestamp": _now_iso(),
                "output": {"text": assembled_text},
                "content_type": "text/plain",
                "metadata": {
                    "input_tokens": input_tokens,
                    "output_tokens": output_tokens,
                    "total_tokens": input_tokens + output_tokens,
                },
            }

    async def _stream_mock(
        self,
        input_data: dict[str, Any],
        tracker: CostTracker,
    ) -> AsyncIterator[AdapterEvent]:
        """Mock streaming for local development without httpx."""
        logger.info("httpx not installed — streaming mock response")

        words = "The analysis shows that the structural integrity is within acceptable parameters. ".split()
        assembled = ""
        for i, word in enumerate(words):
            if self._cancelled:
                break
            token = word + " "
            assembled += token

            yield {
                "type": "chunk",
                "timestamp": _now_iso(),
                "data": token,
                "content_type": "text/plain",
                "sequence": i,
                "is_final": False,
            }
            await asyncio.sleep(0.05)

        yield tracker.tick(10, resource="tokens_output", quantity=len(words))

        yield {
            "type": "completed",
            "timestamp": _now_iso(),
            "output": {"text": assembled.strip()},
            "content_type": "text/plain",
            "metadata": {"_mock": True, "total_tokens": len(words)},
        }

    def _build_request(self, input_data: dict[str, Any]) -> dict[str, Any]:
        """Build the streaming request body."""
        mapping = self._config.input_mapping
        if mapping:
            body: dict[str, Any] = {}
            for target, source in mapping.items():
                val = input_data.get(source, input_data.get(target))
                if val is not None:
                    body[target] = val
            body["stream"] = True
            return body

        provider = self._config.provider or ""
        if "openai" in provider or "deepseek" in provider:
            return {
                "model": self._config.model_id or "gpt-4o",
                "messages": input_data.get("messages", [
                    {"role": "user", "content": input_data.get("prompt", input_data.get("message", ""))},
                ]),
                "stream": True,
                "max_tokens": input_data.get("max_tokens", 4096),
            }

        if "anthropic" in provider:
            return {
                "model": self._config.model_id or "claude-sonnet-4-20250514",
                "messages": input_data.get("messages", [
                    {"role": "user", "content": input_data.get("prompt", input_data.get("message", ""))},
                ]),
                "stream": True,
                "max_tokens": input_data.get("max_tokens", 4096),
            }

        body = dict(input_data)
        body["stream"] = True
        return body

    def _build_headers(self) -> dict[str, str]:
        """Build request headers."""
        headers: dict[str, str] = {
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
        }

        if self._config.headers:
            headers.update(self._config.headers)

        auth = self._config.auth
        if auth and auth.get("type") == "api_key":
            import os
            env_var = auth.get("env_var", "")
            api_key = os.environ.get(env_var, "") if env_var else ""
            if api_key:
                header_name = auth.get("header", "Authorization")
                prefix = auth.get("prefix", "Bearer")
                headers[header_name] = f"{prefix} {api_key}" if prefix else api_key

        return headers

    def _extract_text_delta(self, chunk: dict[str, Any]) -> str:
        """Extract text content from a streaming chunk (provider-agnostic)."""
        # OpenAI / DeepSeek format
        choices = chunk.get("choices", [])
        if choices:
            delta = choices[0].get("delta", {})
            return delta.get("content", "")

        # Anthropic format
        if chunk.get("type") == "content_block_delta":
            return chunk.get("delta", {}).get("text", "")

        # Generic fallback
        return chunk.get("text", chunk.get("content", ""))

    def _extract_usage(self, chunk: dict[str, Any]) -> dict[str, int] | None:
        """Extract token usage from a streaming chunk if available."""
        usage = chunk.get("usage")
        if usage:
            return usage

        # Anthropic puts usage in message_stop events
        if chunk.get("type") == "message_delta":
            return chunk.get("usage")

        return None

    def _compute_token_cost(self, input_tokens: int, output_tokens: int) -> int:
        """Compute cost from token counts using pricing config."""
        # Default cost estimate: ~$0.01 per 1K tokens
        return max(1, (input_tokens + output_tokens) // 100)


def _estimate_tokens(text: str) -> int:
    """Rough token estimate: ~4 chars per token for English text."""
    return max(1, len(text) // 4)
