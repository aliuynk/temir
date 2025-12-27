from typing import Any, Dict, Literal, Optional

import httpx

RunSource = Literal["n8n", "openai_workflow", "external_http", "huggingface_model"]
RunSurface = Literal["slack", "hosted", "embed", "api", "console"]


class Client:
    def __init__(self, base_url: str, token: Optional[str] = None, timeout_seconds: int = 30) -> None:
        self.base_url = base_url.rstrip("/")
        self.token = token
        self._client = httpx.Client(base_url=self.base_url, timeout=timeout_seconds)

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "Client":
        return self

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        self.close()

    def create_run(
        self,
        *,
        tenant_id: str,
        install_id: str,
        helper_id: str,
        helper_version: str,
        source: RunSource,
        price_minor: int,
        inputs: Optional[Dict[str, Any]] = None,
        surface: Optional[RunSurface] = None,
        currency: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
        resale: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        headers = {"content-type": "application/json"}
        if self.token:
            headers["authorization"] = f"Bearer {self.token}"

        payload: Dict[str, Any] = {
            "tenantId": tenant_id,
            "installId": install_id,
            "helperId": helper_id,
            "helperVersion": helper_version,
            "source": source,
            "priceMinor": price_minor,
        }
        if inputs is not None:
            payload["inputs"] = inputs
        if surface is not None:
            payload["surface"] = surface
        if currency is not None:
            payload["currency"] = currency
        if metadata is not None:
            payload["metadata"] = metadata
        if resale is not None:
            payload["resale"] = resale

        resp = self._client.post("/v1/runs", json=payload, headers=headers)
        resp.raise_for_status()
        return resp.json()

    # Backwards-compat alias (v0)
    start_run = create_run

