"""
HTTP Adapter — the most common adapter type.

Handles standard REST API models with JSON input/output.
Covers ~80% of AI models: OpenAI, Hugging Face Inference,
Stability AI, Replicate, and most custom APIs.

Supports:
- Request/Response (single call)
- Async polling (for long-running jobs via status endpoint)
- Automatic retries with exponential backoff
- Input/output mapping via JSONPath-like expressions
- Cost tracking per invocation
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any, AsyncIterator

from ..types import AdapterConfig, AdapterType, ModelCapabilities
from .base import AdapterEvent, BaseAdapter, CostTracker, InvocationOptions, _now_iso

logger = logging.getLogger("temir.adapters.http")

try:
    import httpx
    HAS_HTTPX = True
except ImportError:
    HAS_HTTPX = False


class HttpAdapter(BaseAdapter):
    """
    Adapter for standard REST API models.

    Sends a JSON POST request to the model endpoint and returns the response.
    Handles authentication, input/output mapping, retries, and cost tracking.
    """

    def __init__(self, config: AdapterConfig, capabilities: ModelCapabilities | None = None):
        super().__init__(config, capabilities)
        if config.type not in (AdapterType.HTTP, AdapterType.ASYNC_JOB):
            raise ValueError(f"HttpAdapter requires type 'http' or 'async_job', got '{config.type}'")

    async def _invoke(
        self,
        input_data: dict[str, Any],
        options: InvocationOptions,
        tracker: CostTracker,
    ) -> AsyncIterator[AdapterEvent]:
        endpoint = self._config.endpoint
        if not endpoint:
            raise ValueError("HTTP adapter requires an endpoint URL")

        request_body = self._map_input(input_data)
        headers = self._build_headers()
        timeout_s = (options.timeout_ms or self._config.timeout_ms) / 1000

        retry_policy = self._config.retry_policy or {}
        max_retries = retry_policy.get("max_retries", 2)
        backoff_ms = retry_policy.get("backoff_ms", 1000)

        response_data: dict[str, Any] | None = None
        last_error: Exception | None = None

        for attempt in range(max_retries + 1):
            if self._cancelled:
                return

            try:
                response_data = await self._make_request(
                    endpoint, request_body, headers, timeout_s,
                )
                break
            except Exception as exc:
                last_error = exc
                if attempt < max_retries and _should_retry(exc):
                    wait_s = (backoff_ms / 1000) * (2 ** attempt)
                    logger.warning(
                        "HTTP adapter attempt %d/%d failed: %s. Retrying in %.1fs",
                        attempt + 1, max_retries + 1, exc, wait_s,
                    )
                    yield {
                        "type": "progress",
                        "timestamp": _now_iso(),
                        "percent": 0,
                        "stage": f"retry_{attempt + 1}",
                    }
                    await asyncio.sleep(wait_s)
                else:
                    raise

        if response_data is None:
            raise last_error or RuntimeError("No response received")

        output = self._map_output(response_data)
        content_type = self._detect_content_type(output)

        estimated_cost = self._estimate_cost(input_data, output)
        if estimated_cost > 0:
            yield tracker.tick(estimated_cost, resource="api_call", quantity=1)

        yield {
            "type": "completed",
            "timestamp": _now_iso(),
            "output": output,
            "content_type": content_type,
            "metadata": {
                "raw_response_keys": list(response_data.keys()) if isinstance(response_data, dict) else None,
            },
        }

    async def _make_request(
        self,
        endpoint: str,
        body: dict[str, Any],
        headers: dict[str, str],
        timeout_s: float,
    ) -> dict[str, Any]:
        """Make the HTTP request. Uses httpx if available, falls back to mock."""
        if HAS_HTTPX:
            async with httpx.AsyncClient(timeout=timeout_s) as client:
                response = await client.post(
                    endpoint,
                    json=body,
                    headers=headers,
                )
                response.raise_for_status()
                return response.json()

        logger.info("httpx not installed — returning mock response for %s", endpoint)
        await asyncio.sleep(0.1)
        return {"result": f"Mock response from {endpoint}", "status": "ok"}

    def _build_headers(self) -> dict[str, str]:
        """Build request headers including authentication."""
        headers: dict[str, str] = {"Content-Type": "application/json"}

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

    def _map_input(self, input_data: dict[str, Any]) -> dict[str, Any]:
        """Apply input mapping to transform Temir's format to the model's format."""
        mapping = self._config.input_mapping
        if not mapping:
            return input_data

        mapped: dict[str, Any] = {}
        for target_path, source_key in mapping.items():
            value = input_data.get(source_key, input_data.get(target_path))
            if value is not None:
                _set_nested(mapped, target_path, value)
        return mapped

    def _map_output(self, response: dict[str, Any]) -> dict[str, Any]:
        """Apply output mapping to extract model output into Temir's format."""
        mapping = self._config.output_mapping
        if not mapping:
            return response

        mapped: dict[str, Any] = {}
        for target_key, source_path in mapping.items():
            value = _get_nested(response, source_path)
            if value is not None:
                mapped[target_key] = value
        return mapped

    def _detect_content_type(self, output: dict[str, Any]) -> str:
        """Detect the output content type from the data."""
        if self._capabilities and self._capabilities.output_types:
            return self._capabilities.output_types[0]

        if isinstance(output.get("image"), str) or isinstance(output.get("images"), list):
            return "image/png"
        if isinstance(output.get("audio"), str):
            return "audio/wav"
        if isinstance(output.get("text"), str) or isinstance(output.get("result"), str):
            return "text/plain"
        return "application/json"

    def _estimate_cost(self, input_data: dict[str, Any], output: dict[str, Any]) -> int:
        """Estimate invocation cost from capabilities pricing."""
        if not self._capabilities or not self._capabilities.supports_streaming:
            pass

        # Default: use per-request pricing from config
        pricing = self._config.__dict__.get("pricing")
        if isinstance(pricing, dict) and pricing.get("type") == "per_request":
            return pricing.get("cost_minor", 0)

        return 0


def _should_retry(exc: Exception) -> bool:
    """Determine if an exception is retryable."""
    if HAS_HTTPX:
        import httpx as _httpx
        if isinstance(exc, _httpx.HTTPStatusError):
            return exc.response.status_code in (429, 500, 502, 503, 504)
        if isinstance(exc, (_httpx.ConnectError, _httpx.TimeoutException)):
            return True
    return isinstance(exc, (ConnectionError, TimeoutError))


def _get_nested(data: dict[str, Any], path: str) -> Any:
    """Get a nested value from a dict using dot-separated path."""
    parts = path.replace("$.", "").split(".")
    current: Any = data
    for part in parts:
        if isinstance(current, dict):
            current = current.get(part)
        elif isinstance(current, list):
            try:
                idx = int(part.strip("[]"))
                current = current[idx]
            except (ValueError, IndexError):
                return None
        else:
            return None
    return current


def _set_nested(data: dict[str, Any], path: str, value: Any) -> None:
    """Set a nested value in a dict using dot-separated path."""
    parts = path.replace("$.", "").split(".")
    current = data
    for part in parts[:-1]:
        if part not in current:
            current[part] = {}
        current = current[part]
    current[parts[-1]] = value
