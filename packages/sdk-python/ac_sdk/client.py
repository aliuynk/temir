from typing import Any, Dict, Optional
import httpx


class Client:
    def __init__(self, base_url: str, token: Optional[str] = None) -> None:
        self.base_url = base_url.rstrip("/")
        self.token = token
        self._client = httpx.Client(base_url=self.base_url, timeout=30)

    def start_run(self, helper_id: str, inputs: Dict[str, Any], version: Optional[str] = None) -> Dict[str, Any]:
        headers = {"content-type": "application/json"}
        if self.token:
            headers["authorization"] = f"Bearer {self.token}"
        payload = {"helperId": helper_id, "version": version, "inputs": inputs}
        resp = self._client.post("/v1/runs", json=payload, headers=headers)
        resp.raise_for_status()
        return resp.json()


