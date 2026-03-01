"""
Manifest generation — auto-generate temir.manifest.v1 from decorated agents.

Usage:
    from temir.manifest import generate_manifest
    from my_agents import InvoiceProcessor

    manifest = generate_manifest(InvoiceProcessor)
    print(json.dumps(manifest, indent=2))
"""

from __future__ import annotations

import inspect
import json
from dataclasses import asdict
from typing import Any

from .types import AgentManifest


def generate_manifest(agent_cls: type) -> dict[str, Any]:
    """
    Generate a temir.manifest.v1 JSON dict from a decorated agent class.

    The class must have been decorated with @Agent.
    """
    manifest: AgentManifest | None = getattr(agent_cls, "_temir_manifest", None)
    if manifest is None:
        raise TypeError(
            f"{agent_cls.__name__} is not a Temir agent. "
            f"Decorate it with @Agent(...) first."
        )

    doc = manifest.description or agent_cls.__doc__ or ""
    inputs = _infer_run_inputs(agent_cls)
    outputs = _infer_run_outputs(agent_cls)

    result: dict[str, Any] = {
        "schema": manifest.schema,
        "name": manifest.name,
        "version": manifest.version,
        "description": doc.strip(),
        "surfaces": manifest.surfaces,
        "owner_account_id": manifest.owner_account_id,
        "inputs": inputs,
        "outputs": outputs,
        "pricing": manifest.pricing,
        "host_requirements": manifest.host_requirements,
    }

    if manifest.categories:
        result["categories"] = manifest.categories

    if manifest.interactions:
        result["interactions"] = manifest.interactions

    if manifest.agent:
        result["agent"] = manifest.agent

    if manifest.memory:
        result["memory"] = manifest.memory

    return {k: v for k, v in result.items() if v is not None}


def generate_manifest_json(agent_cls: type, *, indent: int = 2) -> str:
    """Generate a temir.manifest.v1 JSON string from a decorated agent class."""
    return json.dumps(generate_manifest(agent_cls), indent=indent)


def _infer_run_inputs(agent_cls: type) -> list[dict[str, Any]]:
    """Infer manifest inputs from the run() method signature."""
    run_method = getattr(agent_cls, "run", None)
    if run_method is None:
        return []

    sig = inspect.signature(run_method)
    inputs: list[dict[str, Any]] = []

    for name, param in sig.parameters.items():
        if name == "self":
            continue

        input_def: dict[str, Any] = {"name": name, "type": "string", "required": True}

        if param.annotation is not inspect.Parameter.empty:
            ann = param.annotation
            if ann is bytes:
                input_def["type"] = "file"
                input_def["accept"] = ["*/*"]
            elif ann is bool:
                input_def["type"] = "boolean"
            elif ann in (int, float):
                input_def["type"] = "number"
            elif ann is dict or (hasattr(ann, "__origin__") and ann.__origin__ is dict):
                input_def["type"] = "json"
            elif ann is list or (hasattr(ann, "__origin__") and ann.__origin__ is list):
                input_def["type"] = "json"

        if param.default is not inspect.Parameter.empty:
            input_def["required"] = False
            if param.default is not None:
                input_def["default"] = param.default

        inputs.append(input_def)

    return inputs


def _infer_run_outputs(agent_cls: type) -> list[dict[str, Any]]:
    """Infer manifest outputs from the run() return type annotation."""
    run_method = getattr(agent_cls, "run", None)
    if run_method is None:
        return []

    sig = inspect.signature(run_method)
    return_type = sig.return_annotation

    if return_type is inspect.Parameter.empty or return_type is dict:
        return [{"name": "result", "type": "json"}]

    if return_type is str:
        return [{"name": "result", "type": "string"}]

    if return_type is bool:
        return [{"name": "result", "type": "boolean"}]

    if return_type in (int, float):
        return [{"name": "result", "type": "number"}]

    return [{"name": "result", "type": "json"}]
