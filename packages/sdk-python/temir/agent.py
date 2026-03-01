"""
@Agent decorator — the core of the Temir SDK.

Transforms a Python class into a deployable Temir agent with automatic
manifest generation, interaction handling, memory injection, and delegation.

Usage:
    from temir import Agent

    @Agent(
        name="invoice-processor",
        description="Extract and process invoice data",
        pricing={"model": "per_run", "amount_minor": 100},
        surfaces=["slack", "api", "hosted"],
    )
    class InvoiceProcessor:
        async def run(self, invoice_pdf: bytes) -> dict:
            ...
"""

from __future__ import annotations

import asyncio
import inspect
import logging
from dataclasses import asdict
from typing import Any, Callable, Sequence

from .types import (
    AgentManifest,
    BudgetStrategy,
    InteractionPoint,
    MemoryNamespace,
    MemoryScope,
    Pricing,
    PricingModel,
    RunResult,
    RunStatus,
    Surface,
)

logger = logging.getLogger("temir")

# ─────────────────────────────────────────────────────────────────────────────
# Registry — all decorated agents are registered here for CLI discovery
# ─────────────────────────────────────────────────────────────────────────────

_agent_registry: dict[str, type] = {}


def get_registered_agents() -> dict[str, type]:
    return dict(_agent_registry)


# ─────────────────────────────────────────────────────────────────────────────
# @Agent class decorator
# ─────────────────────────────────────────────────────────────────────────────


def Agent(
    name: str,
    *,
    description: str = "",
    version: str = "0.1.0",
    pricing: dict | Pricing | None = None,
    surfaces: Sequence[str | Surface] = ("api",),
    categories: Sequence[str] = (),
    owner: str = "",
    # Agent capabilities
    agentic: bool = False,
    callable: bool = True,
    max_interaction_rounds: int = 10,
    max_concurrent_sub_agents: int = 5,
    protocols: Sequence[str] = ("structured",),
    # Delegation defaults
    delegation_enabled: bool = False,
    delegation_max_depth: int = 3,
    delegation_allowed_helpers: Sequence[str] = (),
    delegation_allowed_categories: Sequence[str] = (),
    delegation_budget_strategy: str | BudgetStrategy = BudgetStrategy.PROPORTIONAL,
    # Memory defaults
    feedback_enabled: bool = False,
    feedback_types: Sequence[str] = ("thumbs",),
    feedback_adaptive: bool = False,
    context_sources: Sequence[str] = (),
    max_context_tokens: int = 4096,
    # Host requirements
    host_level: str = "L1",
    host_profile: str | None = None,
    container_image: str | None = None,
) -> Callable[[type], type]:
    """
    Class decorator that transforms a Python class into a Temir agent.

    The decorated class must implement an async `run` method. It may also
    use @interaction, @memory, and @delegate decorators on its methods/fields.
    """

    def decorator(cls: type) -> type:
        # Validate the class has a run method
        run_method = getattr(cls, "run", None)
        if run_method is None:
            raise TypeError(f"Agent class {cls.__name__} must implement a 'run' method")

        # Resolve pricing
        resolved_pricing = _resolve_pricing(pricing)

        # Collect interaction points from decorated methods
        interactions = _collect_interactions(cls)

        # Collect memory namespaces from decorated fields
        memory_ns = _collect_memory_namespaces(cls)

        # Collect delegation targets from decorated methods
        delegations = _collect_delegations(cls)

        # Auto-detect if agentic based on decorators
        is_agentic = agentic or bool(interactions) or bool(delegations)
        has_delegation = delegation_enabled or bool(delegations)

        # Build manifest
        manifest = AgentManifest(
            name=name,
            version=version,
            description=description or cls.__doc__ or "",
            surfaces=[s.value if isinstance(s, Surface) else s for s in surfaces],
            categories=list(categories),
            owner_account_id=owner,
            pricing=asdict(resolved_pricing),
            interactions=[_interaction_to_dict(ip) for ip in interactions],
            host_requirements=_build_host_requirements(host_level, host_profile, container_image),
        )

        if is_agentic or has_delegation:
            agent_caps: dict[str, Any] = {
                "agentic": is_agentic,
                "callable": callable,
                "protocols": list(protocols),
                "max_interaction_rounds": max_interaction_rounds,
                "max_concurrent_sub_agents": max_concurrent_sub_agents,
            }
            if has_delegation:
                allowed = list(delegation_allowed_helpers)
                if not allowed:
                    allowed = [d._temir_delegate_target for d in delegations]
                agent_caps["delegation"] = {
                    "enabled": True,
                    "max_depth": delegation_max_depth,
                    "allowed_helpers": allowed,
                    "allowed_categories": list(delegation_allowed_categories),
                    "budget_strategy": (
                        delegation_budget_strategy.value
                        if isinstance(delegation_budget_strategy, BudgetStrategy)
                        else delegation_budget_strategy
                    ),
                }
            manifest.agent = agent_caps

        if memory_ns or feedback_enabled:
            manifest.memory = {
                "enabled": bool(memory_ns),
                "namespaces": [_memory_ns_to_dict(ns) for ns in memory_ns],
                "feedback": {
                    "enabled": feedback_enabled,
                    "types": list(feedback_types),
                    "adaptive": feedback_adaptive,
                },
                "context_sources": list(context_sources),
                "max_context_tokens": max_context_tokens,
            }

        # Attach metadata to the class
        cls._temir_manifest = manifest
        cls._temir_interactions = interactions
        cls._temir_memory_namespaces = memory_ns
        cls._temir_delegations = delegations
        cls._temir_agent_name = name

        # Register globally
        _agent_registry[name] = cls

        logger.debug("Registered agent: %s (version=%s, surfaces=%s)", name, version, surfaces)
        return cls

    return decorator


# ─────────────────────────────────────────────────────────────────────────────
# Internal helpers
# ─────────────────────────────────────────────────────────────────────────────


def _resolve_pricing(pricing: dict | Pricing | None) -> Pricing:
    if pricing is None:
        return Pricing(model=PricingModel.FREE, amount_minor=0)
    if isinstance(pricing, Pricing):
        return pricing
    return Pricing(
        model=PricingModel(pricing.get("model", "per_run")),
        amount_minor=pricing.get("amount_minor", 0),
        currency=pricing.get("currency", "USD"),
        platform_take_pct=pricing.get("platform_take_pct", 20.0),
    )


def _collect_interactions(cls: type) -> list[InteractionPoint]:
    points: list[InteractionPoint] = []
    for attr_name in dir(cls):
        attr = getattr(cls, attr_name, None)
        if hasattr(attr, "_temir_interaction"):
            points.append(attr._temir_interaction)
    return points


def _collect_memory_namespaces(cls: type) -> list[MemoryNamespace]:
    namespaces: list[MemoryNamespace] = []
    from .memory import MemoryAccessor
    for attr_name in list(vars(cls)):
        default = getattr(cls, attr_name, None)
        if isinstance(default, MemoryNamespace):
            namespaces.append(default)
        elif isinstance(default, MemoryAccessor):
            namespaces.append(default.namespace)
        elif hasattr(default, "_temir_memory"):
            namespaces.append(default._temir_memory)
    return namespaces


def _collect_delegations(cls: type) -> list:
    targets = []
    for attr_name in dir(cls):
        attr = getattr(cls, attr_name, None)
        if hasattr(attr, "_temir_delegate_target"):
            targets.append(attr)
    return targets


def _interaction_to_dict(ip: InteractionPoint) -> dict:
    d = asdict(ip)
    d["trigger"] = ip.trigger.value
    d["timeout_action"] = ip.timeout_action.value
    d["responder"] = ip.responder.value
    d["priority"] = ip.priority.value
    d["inputs"] = [
        {k: v for k, v in asdict(inp).items() if v is not None}
        for inp in ip.inputs
    ]
    return d


def _memory_ns_to_dict(ns: MemoryNamespace) -> dict:
    d = asdict(ns)
    d["scope"] = ns.scope.value
    return d


def _build_host_requirements(level: str, profile: str | None, image: str | None) -> dict:
    req: dict[str, Any] = {"level": level}
    if profile:
        req["profile"] = profile
    if image:
        req["container"] = {"image": image}
    return req
