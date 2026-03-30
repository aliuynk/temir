"""
Temir CLI — deploy, test, and manage agents from the command line.

Usage:
    temir init                      # Create a new agent project
    temir deploy                    # Build, push, publish to marketplace
    temir test                      # Run locally with mock interactions
    temir manifest                  # Generate and print the manifest
    temir logs <run_id>             # Stream run logs
    temir verify <receipt.json>     # Verify a receipt signature
    temir agents                    # List registered agents
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import importlib
import json
import logging
import os
import sys
from pathlib import Path
from typing import Any

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger("temir")


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="temir",
        description="Temir — the trust layer for AI agents",
    )
    parser.add_argument("--verbose", "-v", action="store_true", help="Enable debug logging")
    subparsers = parser.add_subparsers(dest="command", help="Available commands")

    # ─── init ────────────────────────────────────────────────────────────
    init_parser = subparsers.add_parser("init", help="Create a new agent project")
    init_parser.add_argument("name", nargs="?", default="my-agent", help="Agent name")

    # ─── deploy ──────────────────────────────────────────────────────────
    deploy_parser = subparsers.add_parser("deploy", help="Deploy agent to Temir platform")
    deploy_parser.add_argument("--module", "-m", default=None, help="Python module containing agent(s)")
    deploy_parser.add_argument("--agent", "-a", default=None, help="Specific agent name to deploy")
    deploy_parser.add_argument("--dry-run", action="store_true", help="Print manifest without deploying")

    # ─── test ────────────────────────────────────────────────────────────
    test_parser = subparsers.add_parser("test", help="Run agent locally")
    test_parser.add_argument("--module", "-m", default=None, help="Python module containing agent(s)")
    test_parser.add_argument("--agent", "-a", default=None, help="Specific agent name to test")
    test_parser.add_argument("--inputs", "-i", default="{}", help="JSON string of inputs")
    test_parser.add_argument("--interactive", action="store_true", help="Prompt for interactions")

    # ─── manifest ────────────────────────────────────────────────────────
    manifest_parser = subparsers.add_parser("manifest", help="Generate manifest")
    manifest_parser.add_argument("--module", "-m", default=None, help="Python module containing agent(s)")
    manifest_parser.add_argument("--agent", "-a", default=None, help="Specific agent name")

    # ─── verify ──────────────────────────────────────────────────────────
    verify_parser = subparsers.add_parser("verify", help="Verify a receipt")
    verify_parser.add_argument("receipt", help="Path to receipt JSON file")
    verify_parser.add_argument("--jwks-url", default="https://api.temir.ai/v1/keys/jwks", help="JWKS URL")

    # ─── agents ──────────────────────────────────────────────────────────
    agents_parser = subparsers.add_parser("agents", help="List registered agents")
    agents_parser.add_argument("--module", "-m", default=None, help="Python module containing agent(s)")

    # ─── version ─────────────────────────────────────────────────────────
    subparsers.add_parser("version", help="Print SDK version")

    # ─── execute ─────────────────────────────────────────────────────────
    execute_parser = subparsers.add_parser("execute", help="Execute agent in a container/runtime")
    execute_parser.add_argument("--module", "-m", default=None, help="Python module containing agent(s)")
    execute_parser.add_argument("--agent", "-a", default=None, help="Specific agent name to execute")
    execute_parser.add_argument(
        "--inputs",
        "-i",
        default=os.environ.get("TEMIR_INPUTS_JSON", "{}"),
        help="JSON string of inputs (defaults to TEMIR_INPUTS_JSON)",
    )

    args = parser.parse_args()

    if args.verbose:
        logging.getLogger("temir").setLevel(logging.DEBUG)

    if args.command is None:
        parser.print_help()
        _print_banner()
        return

    handlers = {
        "init": _handle_init,
        "deploy": _handle_deploy,
        "test": _handle_test,
        "manifest": _handle_manifest,
        "verify": _handle_verify,
        "agents": _handle_agents,
        "version": _handle_version,
        "execute": _handle_execute,
    }

    handler = handlers.get(args.command)
    if handler:
        handler(args)
    else:
        parser.print_help()


def _print_banner() -> None:
    print("\n  Temir — the trust layer for AI agents")
    print("  Every action receipted. Every delegation budgeted.")
    print("  https://temir.ai\n")


# ─────────────────────────────────────────────────────────────────────────────
# Command Handlers
# ─────────────────────────────────────────────────────────────────────────────


def _handle_init(args: argparse.Namespace) -> None:
    name = args.name
    project_dir = Path(name)

    if project_dir.exists():
        logger.error("Directory '%s' already exists", name)
        sys.exit(1)

    project_dir.mkdir(parents=True)

    agent_file = project_dir / "agent.py"
    agent_file.write_text(f'''"""
{name} — a Temir agent.

Deploy: temir deploy
Test:   temir test
"""

from temir import Agent, interaction, memory, delegate


@Agent(
    name="{name}",
    description="Describe what your agent does",
    version="0.1.0",
    pricing={{"model": "per_run", "amount_minor": 100}},
    surfaces=["api", "slack", "hosted"],
    feedback_enabled=True,
)
class {_to_class_name(name)}:
    """Your agent description here."""

    cache = memory(scope="tenant", namespace="cache")

    @interaction(trigger="on_ambiguity", timeout=300, responder="human")
    async def clarify(self, question: str, options: list) -> str:
        """Ask for clarification when the input is ambiguous."""
        return {{"type": "enum", "options": options}}

    async def run(self, input_text: str) -> dict:
        cached = await self.cache.get(input_text)
        if cached:
            return cached

        result = {{"output": f"Processed: {{input_text}}"}}
        await self.cache.set(input_text, result)
        return result
''')

    pyproject = project_dir / "pyproject.toml"
    pyproject.write_text(f'''[project]
name = "{name}"
version = "0.1.0"
requires-python = ">=3.10"
dependencies = [
    "temir-sdk>=0.2.0",
]

[tool.temir]
module = "agent"
''')

    readme = project_dir / "README.md"
    readme.write_text(f'''# {name}

A Temir agent. Built with the trust layer for AI agents.

## Quick Start

```bash
pip install temir-sdk
temir test --module agent
temir deploy --module agent
```

## What it does

Describe your agent here.

## Pricing

$1.00 per run (100 minor units).

## Surfaces

- API
- Slack
- Hosted
''')

    logger.info("Created agent project: %s/", name)
    logger.info("")
    logger.info("  cd %s", name)
    logger.info("  pip install temir-sdk")
    logger.info("  temir test --module agent")
    logger.info("  temir deploy --module agent")


def _handle_deploy(args: argparse.Namespace) -> None:
    agents = _load_agents(args.module)
    target = args.agent

    if not agents:
        logger.error("No agents found. Use @Agent decorator or specify --module.")
        sys.exit(1)

    from .manifest import generate_manifest

    for name, cls in agents.items():
        if target and name != target:
            continue

        manifest = generate_manifest(cls)
        manifest_json = json.dumps(manifest, indent=2)

        if args.dry_run:
            logger.info("Manifest for %s:", name)
            print(manifest_json)
            continue

        api_key = os.environ.get("TEMIR_ACCESS_TOKEN") or os.environ.get("TEMIR_API_KEY")
        if not api_key:
            logger.error("Set TEMIR_ACCESS_TOKEN (or TEMIR_API_KEY) environment variable to deploy.")
            logger.info("Manifest (dry run):")
            print(manifest_json)
            sys.exit(1)

        logger.info("Deploying %s (v%s)...", name, manifest.get("version", "?"))
        asyncio.run(_deploy_agent(manifest, api_key))
        logger.info("Deployed: %s", name)


async def _deploy_agent(manifest: dict, api_key: str) -> None:
    from .client import TemirClient

    tenant_id = os.environ.get("TEMIR_TENANT_ID", "").strip()
    if not tenant_id:
        logger.error("Set TEMIR_TENANT_ID environment variable to deploy.")
        sys.exit(1)

    async with TemirClient(api_key=api_key) as client:
        result = await client.publish_helper(manifest, tenant_id=tenant_id)
        logger.info("  Helper ID: %s", result.get("helperId", "?"))
        logger.info("  Version:   %s", result.get("version", "?"))


def _handle_test(args: argparse.Namespace) -> None:
    agents = _load_agents(args.module)
    target = args.agent

    if not agents:
        logger.error("No agents found.")
        sys.exit(1)

    agent_name = target or next(iter(agents))
    agent_cls = agents.get(agent_name)
    if not agent_cls:
        logger.error("Agent '%s' not found. Available: %s", agent_name, list(agents.keys()))
        sys.exit(1)

    try:
        inputs = json.loads(args.inputs)
    except json.JSONDecodeError:
        logger.error("Invalid JSON inputs: %s", args.inputs)
        sys.exit(1)

    from .runtime import LocalRuntime

    runtime = LocalRuntime(auto_approve_interactions=not args.interactive)

    logger.info("Testing agent: %s", agent_name)
    logger.info("Inputs: %s", json.dumps(inputs, indent=2) if inputs else "(none)")
    logger.info("─" * 50)

    result = asyncio.run(runtime.run(agent_cls, inputs=inputs))

    logger.info("─" * 50)
    logger.info("Status:   %s", result.status.value)
    logger.info("Duration: %dms", result.duration_ms)

    if result.status == "succeeded":
        logger.info("Outputs:")
        print(json.dumps(result.outputs, indent=2, default=str))
    else:
        logger.error("Error: %s", result.error)

    if runtime._interactions_log:
        logger.info("\nInteractions (%d):", len(runtime._interactions_log))
        for i, req in enumerate(runtime._interactions_log, 1):
            logger.info("  %d. %s — %s", i, req["name"], req["prompt"])

    if runtime._delegations_log:
        logger.info("\nDelegations (%d):", len(runtime._delegations_log))
        for d in runtime._delegations_log:
            logger.info("  → %s (budget: %d)", d["target"], d["budget_ceiling"])


def _handle_manifest(args: argparse.Namespace) -> None:
    agents = _load_agents(args.module)
    target = args.agent

    if not agents:
        logger.error("No agents found.")
        sys.exit(1)

    from .manifest import generate_manifest_json

    for name, cls in agents.items():
        if target and name != target:
            continue
        logger.info("# %s", name)
        print(generate_manifest_json(cls))
        print()


def _handle_verify(args: argparse.Namespace) -> None:
    from .receipt import load_receipt, verify_receipt

    receipt_path = args.receipt
    if not Path(receipt_path).exists():
        logger.error("File not found: %s", receipt_path)
        sys.exit(1)

    receipt = load_receipt(receipt_path)
    result = asyncio.run(verify_receipt(receipt, jwks_url=args.jwks_url))

    if result.valid:
        logger.info("VALID")
    else:
        logger.error("INVALID — %s", result.status)

    if result.signer:
        logger.info("  Signer:    %s", result.signer)
    if result.host_id:
        logger.info("  Host:      %s", result.host_id)
    if result.algorithm:
        logger.info("  Algorithm: %s", result.algorithm)
    if result.error:
        logger.info("  Note:      %s", result.error)

    if result.receipt_summary:
        logger.info("")
        for k, v in result.receipt_summary.items():
            logger.info("  %-16s %s", f"{k}:", v)


def _handle_agents(args: argparse.Namespace) -> None:
    agents = _load_agents(args.module)

    if not agents:
        logger.info("No agents found.")
        return

    for name, cls in agents.items():
        manifest = getattr(cls, "_temir_manifest", None)
        if manifest:
            surfaces = ", ".join(manifest.surfaces)
            interactions = len(manifest.interactions)
            has_memory = manifest.memory is not None and manifest.memory.get("enabled")
            has_delegation = manifest.agent is not None and manifest.agent.get("delegation", {}).get("enabled")

            features = []
            if interactions:
                features.append(f"{interactions} interactions")
            if has_memory:
                features.append("memory")
            if has_delegation:
                features.append("delegation")

            feature_str = f" [{', '.join(features)}]" if features else ""
            logger.info("  %s (v%s) — %s%s", name, manifest.version, surfaces, feature_str)
        else:
            logger.info("  %s", name)


def _handle_version(args: argparse.Namespace) -> None:
    print("temir-sdk 0.2.0")


def _handle_execute(args: argparse.Namespace) -> None:
    agents = _load_agents(args.module)
    target = args.agent

    if not agents:
        logger.error("No agents found.")
        sys.exit(1)

    agent_name = target or next(iter(agents))
    agent_cls = agents.get(agent_name)
    if not agent_cls:
        logger.error("Agent '%s' not found. Available: %s", agent_name, list(agents.keys()))
        sys.exit(1)

    try:
        inputs = json.loads(args.inputs or "{}")
    except json.JSONDecodeError as exc:
        logger.error("Invalid JSON inputs: %s", exc)
        sys.exit(1)

    from .runtime import LocalRuntime, PlatformRuntime

    if os.environ.get("TEMIR_RUN_TOKEN"):
        runtime: LocalRuntime | PlatformRuntime = PlatformRuntime()
    else:
        runtime = LocalRuntime(auto_approve_interactions=True)

    result = asyncio.run(runtime.run(agent_cls, inputs=inputs))

    if isinstance(runtime, PlatformRuntime):
        asyncio.run(runtime.close())

    outputs = result.outputs if isinstance(result.outputs, dict) else {}
    encoded = base64.b64encode(json.dumps(outputs).encode("utf-8")).decode("ascii")
    print(f"TEMIR_OUTPUTS_JSON={encoded}")

    if result.status.value != "succeeded":
        logger.error("Execution failed: %s", (result.error or {}).get("message", result.status.value))
        sys.exit(1)


# ─────────────────────────────────────────────────────────────────────────────
# Utilities
# ─────────────────────────────────────────────────────────────────────────────


def _load_agents(module_name: str | None) -> dict[str, type]:
    """Load agents from a module or discover from registry."""
    if module_name:
        sys.path.insert(0, os.getcwd())
        try:
            importlib.import_module(module_name)
        except ModuleNotFoundError as exc:
            logger.error("Module not found: %s (%s)", module_name, exc)
            sys.exit(1)

    from .agent import get_registered_agents

    return get_registered_agents()


def _to_class_name(slug: str) -> str:
    """Convert a slug like 'my-agent' to 'MyAgent'."""
    return "".join(word.capitalize() for word in slug.replace("-", "_").split("_"))


if __name__ == "__main__":
    main()
