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
        run_token: str | None = None,
        base_url: str | None = None,
        timeout: int = DEFAULT_TIMEOUT,
    ) -> None:
        self.api_key = (
            api_key
            or os.environ.get("TEMIR_ACCESS_TOKEN", "")
            or os.environ.get("TEMIR_API_KEY", "")
        )
        self.run_token = run_token or os.environ.get("TEMIR_RUN_TOKEN", "")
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
        if self.run_token:
            headers["x-temir-run-token"] = self.run_token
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

    async def publish_helper(self, manifest: dict[str, Any], *, tenant_id: str) -> dict[str, Any]:
        helper_id = str(manifest.get("name") or "").strip()
        version = str(manifest.get("version") or "").strip()

        if not helper_id:
            raise ValueError("manifest.name is required to publish a helper")
        if not version:
            raise ValueError("manifest.version is required to publish a helper")

        create_resp = await self._client.post(
            "/v1/builder/helpers",
            json={
                "helperId": helper_id,
                "tenantId": tenant_id,
                "manifest": manifest,
                "draft": False,
            },
        )
        if create_resp.status_code not in (409,):
            create_resp.raise_for_status()
            return create_resp.json()

        version_resp = await self._client.post(
            f"/v1/builder/helpers/{helper_id}/versions",
            params={"tenantId": tenant_id},
            json={
                "version": version,
                "manifest": manifest,
                "publish": True,
            },
        )
        if version_resp.status_code not in (409,):
            version_resp.raise_for_status()
            return version_resp.json()

        publish_resp = await self._client.post(
            f"/v1/builder/helpers/{helper_id}/versions/{version}/publish",
            params={"tenantId": tenant_id},
            json={},
        )
        publish_resp.raise_for_status()
        return publish_resp.json()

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

    # ─── Runtime Endpoints ──────────────────────────────────────────────────

    async def request_runtime_interaction(
        self,
        run_id: str,
        *,
        interaction_name: str,
        prompt: str,
        context: dict[str, Any] | None = None,
        inputs_schema: list[dict[str, Any]] | None = None,
        dynamic_options: dict[str, list[dict[str, Any]]] | None = None,
        priority: str = "normal",
        requires_approval: bool = False,
        timeout_seconds: int = 300,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "interactionName": interaction_name,
            "prompt": prompt,
            "priority": priority,
            "requiresApproval": requires_approval,
            "timeoutSeconds": timeout_seconds,
        }
        if context is not None:
            payload["context"] = context
        if inputs_schema is not None:
            payload["inputsSchema"] = inputs_schema
        if dynamic_options is not None:
            payload["dynamicOptions"] = dynamic_options
        resp = await self._client.post(f"/v1/runtime/runs/{run_id}/interactions/request", json=payload)
        resp.raise_for_status()
        return resp.json()

    async def get_runtime_interaction(self, run_id: str, interaction_id: str) -> dict[str, Any]:
        resp = await self._client.get(f"/v1/runtime/runs/{run_id}/interactions/{interaction_id}")
        resp.raise_for_status()
        return resp.json()

    async def timeout_runtime_interaction(
        self,
        run_id: str,
        interaction_id: str,
        *,
        resume_status: str = "running",
    ) -> dict[str, Any]:
        resp = await self._client.post(
            f"/v1/runtime/runs/{run_id}/interactions/{interaction_id}/timeout",
            json={"resumeStatus": resume_status},
        )
        resp.raise_for_status()
        return resp.json()

    async def create_delegated_run(
        self,
        run_id: str,
        *,
        target_helper_id: str,
        inputs: dict[str, Any] | None = None,
        target_version: str | None = None,
        budget_ceiling_minor: int | None = None,
        timeout_ms: int | None = None,
        await_result: bool = True,
        instructions: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "targetHelperId": target_helper_id,
            "awaitResult": await_result,
        }
        if inputs is not None:
            payload["inputs"] = inputs
        if target_version is not None:
            payload["targetVersion"] = target_version
        if budget_ceiling_minor is not None:
            payload["budgetCeilingMinor"] = budget_ceiling_minor
        if timeout_ms is not None:
            payload["timeoutMs"] = timeout_ms
        if instructions is not None:
            payload["instructions"] = instructions
        if metadata is not None:
            payload["metadata"] = metadata
        resp = await self._client.post(f"/v1/runtime/runs/{run_id}/delegations", json=payload)
        resp.raise_for_status()
        return resp.json()

    async def get_delegated_run(self, run_id: str, child_run_id: str) -> dict[str, Any]:
        resp = await self._client.get(f"/v1/runtime/runs/{run_id}/delegations/{child_run_id}")
        resp.raise_for_status()
        return resp.json()

    async def runtime_memory_get(
        self,
        helper_id: str,
        namespace: str,
        *,
        key: str | None = None,
        scope: str | None = None,
        prefix: str | None = None,
        limit: int | None = None,
    ) -> dict[str, Any]:
        params: dict[str, Any] = {"namespace": namespace}
        if key is not None:
            params["key"] = key
        if scope is not None:
            params["scope"] = scope
        if prefix is not None:
            params["prefix"] = prefix
        if limit is not None:
            params["limit"] = limit
        resp = await self._client.get(f"/v1/runtime/helpers/{helper_id}/memory", params=params)
        resp.raise_for_status()
        return resp.json()

    async def runtime_memory_set(
        self,
        helper_id: str,
        namespace: str,
        key: str,
        value: Any,
        *,
        scope: str | None = None,
        confidence: float | None = None,
        ttl_seconds: int | None = None,
    ) -> dict[str, Any]:
        params: dict[str, Any] = {}
        if scope is not None:
            params["scope"] = scope
        payload: dict[str, Any] = {
            "namespace": namespace,
            "key": key,
            "value": value,
        }
        if confidence is not None:
            payload["confidence"] = confidence
        if ttl_seconds is not None:
            payload["ttlSeconds"] = ttl_seconds
        resp = await self._client.put(
            f"/v1/runtime/helpers/{helper_id}/memory",
            params=params,
            json=payload,
        )
        resp.raise_for_status()
        return resp.json()

    async def runtime_memory_delete(
        self,
        helper_id: str,
        *,
        namespace: str | None = None,
        key: str | None = None,
        scope: str | None = None,
    ) -> dict[str, Any]:
        params: dict[str, Any] = {}
        if namespace is not None:
            params["namespace"] = namespace
        if key is not None:
            params["key"] = key
        if scope is not None:
            params["scope"] = scope
        resp = await self._client.delete(f"/v1/runtime/helpers/{helper_id}/memory", params=params)
        resp.raise_for_status()
        return resp.json()
