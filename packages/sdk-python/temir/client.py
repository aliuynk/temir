"""
Temir API client — low-level HTTP client for the Temir platform.

This is the foundation for both the SDK runtime and the CLI.
It handles authentication, request signing, and response parsing.

Usage:
    from temir.client import TemirClient

    async with TemirClient(api_key="tk_...") as client:
        run = await client.create_run(...)
        receipt = await client.get_receipt(run["runId"])
"""

from __future__ import annotations

import os
from typing import Any

import httpx

DEFAULT_BASE_URL = "https://api.temir.ai"
DEFAULT_TIMEOUT = 60


class TemirClient:
    """Async HTTP client for the Temir API."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        base_url: str | None = None,
        timeout: int = DEFAULT_TIMEOUT,
    ) -> None:
        self.api_key = api_key or os.environ.get("TEMIR_API_KEY", "")
        self.base_url = (base_url or os.environ.get("TEMIR_API_URL", DEFAULT_BASE_URL)).rstrip("/")
        self._client = httpx.AsyncClient(
            base_url=self.base_url,
            timeout=timeout,
            headers=self._build_headers(),
        )

    def _build_headers(self) -> dict[str, str]:
        headers = {"content-type": "application/json", "user-agent": "temir-sdk-python/0.2.0"}
        if self.api_key:
            headers["authorization"] = f"Bearer {self.api_key}"
        return headers

    async def __aenter__(self) -> TemirClient:
        return self

    async def __aexit__(self, *args: Any) -> None:
        await self.close()

    async def close(self) -> None:
        await self._client.aclose()

    # ─── Runs ────────────────────────────────────────────────────────────────

    async def create_run(
        self,
        *,
        tenant_id: str,
        install_id: str,
        helper_id: str,
        helper_version: str,
        source: str = "external_http",
        price_minor: int = 0,
        inputs: dict[str, Any] | None = None,
        surface: str | None = None,
        currency: str = "USD",
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "tenantId": tenant_id,
            "installId": install_id,
            "helperId": helper_id,
            "helperVersion": helper_version,
            "source": source,
            "priceMinor": price_minor,
        }
        if inputs:
            payload["inputs"] = inputs
        if surface:
            payload["surface"] = surface
        if currency:
            payload["currency"] = currency
        if metadata:
            payload["metadata"] = metadata
        resp = await self._client.post("/v1/runs", json=payload)
        resp.raise_for_status()
        return resp.json()

    async def get_run(self, run_id: str, *, tenant_id: str) -> dict[str, Any]:
        resp = await self._client.get(f"/v1/runs/{run_id}", params={"tenantId": tenant_id})
        resp.raise_for_status()
        return resp.json()

    async def cancel_run(self, run_id: str, *, tenant_id: str, reason: str = "") -> dict[str, Any]:
        resp = await self._client.post(
            f"/v1/runs/{run_id}/cancel",
            params={"tenantId": tenant_id},
            json={"reason": reason},
        )
        resp.raise_for_status()
        return resp.json()

    # ─── Interactions ────────────────────────────────────────────────────────

    async def respond_to_interaction(
        self,
        run_id: str,
        interaction_id: str,
        *,
        action: str = "respond",
        data: dict[str, Any] | None = None,
        message: str | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"action": action}
        if data:
            payload["data"] = data
        if message:
            payload["message"] = message
        resp = await self._client.post(
            f"/v1/runs/{run_id}/interactions/{interaction_id}",
            json=payload,
        )
        resp.raise_for_status()
        return resp.json()

    async def get_active_interaction(self, run_id: str) -> dict[str, Any] | None:
        resp = await self._client.get(f"/v1/runs/{run_id}/interaction")
        if resp.status_code == 404:
            return None
        resp.raise_for_status()
        return resp.json()

    async def list_pending_interactions(self, *, tenant_id: str) -> list[dict[str, Any]]:
        resp = await self._client.get("/v1/interactions", params={"tenantId": tenant_id, "status": "pending"})
        resp.raise_for_status()
        return resp.json().get("interactions", [])

    # ─── Receipts ────────────────────────────────────────────────────────────

    async def get_receipt(self, run_id: str, *, tenant_id: str) -> dict[str, Any]:
        resp = await self._client.get(f"/v1/receipts/{run_id}", params={"tenantId": tenant_id})
        resp.raise_for_status()
        return resp.json()

    async def verify_receipt(self, receipt_json: dict[str, Any]) -> dict[str, Any]:
        resp = await self._client.post("/v1/receipts/verify", json=receipt_json)
        resp.raise_for_status()
        return resp.json()

    # ─── Memory ──────────────────────────────────────────────────────────────

    async def memory_get(
        self,
        helper_id: str,
        namespace: str,
        key: str,
        *,
        tenant_id: str,
    ) -> Any:
        resp = await self._client.get(
            f"/v1/helpers/{helper_id}/memory",
            params={"tenantId": tenant_id, "namespace": namespace, "key": key},
        )
        if resp.status_code == 404:
            return None
        resp.raise_for_status()
        return resp.json().get("value")

    async def memory_set(
        self,
        helper_id: str,
        namespace: str,
        key: str,
        value: Any,
        *,
        tenant_id: str,
        confidence: float | None = None,
    ) -> None:
        payload: dict[str, Any] = {"namespace": namespace, "key": key, "value": value}
        if confidence is not None:
            payload["confidence"] = confidence
        resp = await self._client.put(
            f"/v1/helpers/{helper_id}/memory",
            params={"tenantId": tenant_id},
            json=payload,
        )
        resp.raise_for_status()

    # ─── Feedback ────────────────────────────────────────────────────────────

    async def submit_feedback(
        self,
        run_id: str,
        *,
        tenant_id: str,
        feedback_type: str = "thumbs",
        thumbs: str | None = None,
        rating: int | None = None,
        text: str | None = None,
        corrections: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"type": feedback_type}
        if thumbs:
            payload["thumbs"] = thumbs
        if rating is not None:
            payload["rating"] = rating
        if text:
            payload["text"] = text
        if corrections:
            payload["corrections"] = corrections
        resp = await self._client.post(
            f"/v1/runs/{run_id}/feedback",
            params={"tenantId": tenant_id},
            json=payload,
        )
        resp.raise_for_status()
        return resp.json()

    # ─── Catalog ─────────────────────────────────────────────────────────────

    async def publish_helper(self, manifest: dict[str, Any]) -> dict[str, Any]:
        resp = await self._client.post("/v1/helpers", json=manifest)
        resp.raise_for_status()
        return resp.json()

    async def discover_agents(
        self,
        *,
        tenant_id: str,
        category: str | None = None,
        budget_max_minor: int | None = None,
    ) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"tenantId": tenant_id}
        if category:
            params["category"] = category
        if budget_max_minor is not None:
            params["budget_max_minor"] = budget_max_minor
        resp = await self._client.get("/v1/agents/discover", params=params)
        resp.raise_for_status()
        return resp.json().get("helpers", [])

    # ─── Run Groups ──────────────────────────────────────────────────────────

    async def get_run_group(self, run_group_id: str, *, tenant_id: str) -> dict[str, Any]:
        resp = await self._client.get(
            f"/v1/run-groups/{run_group_id}",
            params={"tenantId": tenant_id},
        )
        resp.raise_for_status()
        return resp.json()
