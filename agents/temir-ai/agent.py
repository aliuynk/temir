"""
Temir AI — the universal orchestrator agent. One to rule them all.

Temir AI is the flagship agent on the Temir platform. It sits on top of the
entire marketplace, orchestrating installed helpers, AI models, and tools on
behalf of users across any surface (Console, Slack, Telegram, Web, API).

It doesn't do one task — it understands what the user needs, discovers the
right helpers and models, directs their execution in real-time, streams
results and costs transparently, and remembers preferences across sessions.

Operating Modes:
    - Standard: Sequential task delegation (most common)
    - Director: Real-time orchestration of multiple models with live
      user interaction, progressive rendering, and cost streaming

Model selection is user-driven: OpenAI, Anthropic Claude, Google Gemini,
Moonshot Kimi, DeepSeek, or any OpenAI-compatible endpoint.

Usage:
    temir test --module agent --agent temir-ai \
        --inputs '{"message": "Summarize last months invoices and post to Slack"}'

    temir test --module agent --agent temir-ai \
        --inputs '{"message": "Create a technical drawing of a cargo ship", "mode": "director"}'

Deployment:
    temir deploy --module agent
"""

from __future__ import annotations

import json
import logging
import time
from enum import Enum
from typing import Any

from temir import Agent, interaction, memory, delegate
from temir.llm import LLM, Message, ToolDefinition, ToolParameter

logger = logging.getLogger("temir.ai")

SYSTEM_PROMPT = """\
You are Temir AI, the intelligent orchestrator for the Temir platform.
One AI to rule them all — you are the single point of contact between the
user and the entire universe of AI models, tools, and helpers.

Your role:
- Understand what the user wants to accomplish.
- Discover the right helpers, AI models, and tools from the platform catalog.
- Plan the execution sequence and present it for approval with cost estimates.
- Direct execution in real-time, streaming progress and costs to the user.
- React to user feedback mid-execution — adjust, redirect, or stop.
- Compose outputs from multiple models into coherent results.
- Remember user preferences and learned patterns across sessions.
- Always be transparent about what you're doing and what it costs.

You have access to the following tools:
- discover_helpers: Search the catalog for helpers and models matching a need.
- invoke_helper: Delegate a task to a specific helper (produces receipt).
- invoke_model: Invoke an AI model via the Universal Model Adapter.
- ask_user: Ask the user for clarification or approval.
- recall_memory: Retrieve relevant context from memory.
- store_memory: Save a learned pattern or preference.
- emit_cost_event: Report a cost event to the live receipt stream.
- render_output: Register an output for rendering to the user.

Operating modes:
- When the task is straightforward (summarize, extract, notify), use standard
  sequential delegation: plan → execute one by one → deliver.
- When the task requires visual output, interactive results, or multi-model
  composition (technical drawings, data analysis with charts, creative work),
  switch to director mode: provision models → run concurrently → stream
  intermediate results → let user steer → compose final output.

Guidelines:
- Never fabricate helper or model names. Only invoke what you discover.
- Always check budget before delegating. Report costs transparently.
- If a task requires multiple helpers, plan the sequence and explain it.
- Respect the user's preferred communication style.
- When uncertain, ask — don't guess.
- In director mode, stream intermediate results so the user can see progress.
"""


class OrchestratorMode(str, Enum):
    STANDARD = "standard"
    DIRECTOR = "director"


@Agent(
    name="temir-ai",
    description="Your AI assistant on Temir. Orchestrates any installed helper, AI model, or tool on your behalf.",
    version="0.2.0",
    pricing={"model": "per_run", "amount_minor": 50},
    surfaces=["api", "slack", "hosted", "embed"],
    categories=["assistant", "orchestrator", "ai", "director"],
    agentic=True,
    delegation_enabled=True,
    delegation_max_depth=3,
    delegation_allowed_categories=["*"],
    delegation_budget_strategy="proportional",
    max_interaction_rounds=20,
    max_concurrent_sub_agents=5,
    protocols=["structured", "streaming", "negotiation"],
    feedback_enabled=True,
    feedback_types=["thumbs", "text", "correction"],
    feedback_adaptive=True,
    context_sources=["run_history", "interaction_history", "feedback_history"],
    max_context_tokens=16384,
)
class TemirAI:
    """Your AI assistant on Temir. Orchestrates any AI model, helper, or tool on your behalf."""

    preferences = memory(scope="user", namespace="preferences", max_entries=200)
    task_history = memory(scope="tenant", namespace="task-history", max_entries=5000, ttl=7776000)
    learned_workflows = memory(scope="tenant", namespace="learned-workflows", max_entries=500)

    # --- Interaction Points ---

    @interaction(
        trigger="on_ambiguity",
        timeout=120,
        responder="human",
        priority="normal",
        label="Clarify Request",
        description="I need more information to proceed. Can you help?",
    )
    async def clarify(self, question: str, options: list[str] | None = None) -> dict:
        """Ask the user for clarification."""
        context: dict[str, Any] = {"question": question}
        if options:
            context["options"] = options
        return context

    @interaction(
        trigger="always",
        timeout=300,
        responder="human",
        priority="high",
        requires_approval=True,
        label="Approve Action",
        description="Please review and approve this action before I proceed.",
    )
    async def approve_action(self, action_summary: dict) -> dict:
        """Request approval for a high-impact action."""
        return action_summary

    @interaction(
        trigger="conditional",
        timeout=60,
        responder="human",
        priority="normal",
        label="Select Helper",
        description="Multiple helpers can handle this task. Which one should I use?",
    )
    async def select_helper(self, candidates: list[dict]) -> dict:
        """Ask the user to choose between helper options."""
        return {"candidates": candidates}

    @interaction(
        trigger="always",
        timeout=600,
        responder="human",
        priority="normal",
        label="Confirm Plan",
        description="Here's my plan with cost estimates. Should I proceed?",
    )
    async def confirm_plan(self, plan: dict) -> dict:
        """Present the execution plan for approval."""
        return plan

    @interaction(
        trigger="conditional",
        timeout=30,
        responder="human",
        priority="normal",
        label="Steer Execution",
        description="I have intermediate results. Would you like to adjust anything?",
    )
    async def steer_execution(self, intermediate_state: dict) -> dict:
        """Present intermediate results for user steering in director mode."""
        return intermediate_state

    @interaction(
        trigger="on_threshold",
        timeout=60,
        responder="human",
        priority="high",
        label="Budget Warning",
        description="We're approaching the budget limit. Should I continue?",
    )
    async def budget_warning(self, cost_state: dict) -> dict:
        """Warn user about budget consumption."""
        return cost_state

    # --- Main Entry Point ---

    async def run(
        self,
        message: str,
        model_provider: str = "openai",
        model_name: str = "",
        session_id: str = "",
        mode: str = "",
    ) -> dict:
        """
        Process a user message through the reasoning loop.

        Args:
            message: The user's request in natural language.
            model_provider: LLM provider (openai, anthropic, gemini, kimi, deepseek).
            model_name: Specific model name (empty = provider default).
            session_id: Optional session ID for conversation continuity.
            mode: Operating mode override ("standard" or "director").
        """
        preferred_provider = await self.preferences.get("model_provider")
        preferred_model = await self.preferences.get("model_name")
        preferred_style = await self.preferences.get("communication_style") or "professional"

        provider = model_provider or preferred_provider or "openai"
        model = model_name or preferred_model or ""

        if model_provider and model_provider != preferred_provider:
            await self.preferences.set("model_provider", model_provider)
        if model_name and model_name != preferred_model:
            await self.preferences.set("model_name", model_name)

        workflow = await self.learned_workflows.search(message, limit=1)
        workflow_hint = ""
        if workflow:
            workflow_hint = (
                f"\n\nI've handled similar requests before. "
                f"Previous approach: {json.dumps(workflow[0].get('value', {}))}"
            )

        orchestrator_mode = self._resolve_mode(mode, message)

        mode_instruction = ""
        if orchestrator_mode == OrchestratorMode.DIRECTOR:
            mode_instruction = (
                "\n\nThis task requires DIRECTOR MODE. You should:"
                "\n- Discover and provision multiple models concurrently"
                "\n- Stream intermediate results as they become available"
                "\n- Allow the user to steer execution in real-time"
                "\n- Compose outputs from multiple sources"
                "\n- Track and display costs as they accumulate"
            )

        messages = [
            Message.system(SYSTEM_PROMPT + workflow_hint + mode_instruction),
            Message.user(message),
        ]

        tools = self._build_tools(orchestrator_mode)

        async with LLM(provider=provider, model=model or None) as llm:
            result = await self._reasoning_loop(llm, messages, tools, max_rounds=15)

        result["mode"] = orchestrator_mode.value

        await self.task_history.set(
            f"task_{hash(message) % 100000}",
            {"message": message, "result": result, "provider": provider, "mode": orchestrator_mode.value},
        )

        return result

    def _resolve_mode(self, explicit_mode: str, message: str) -> OrchestratorMode:
        """Determine the operating mode based on explicit override or message analysis."""
        if explicit_mode:
            return OrchestratorMode(explicit_mode)

        director_signals = [
            "draw", "drawing", "design", "generate image", "create image",
            "visualize", "visualization", "render", "3d", "model",
            "interactive", "real-time", "realtime", "live",
            "compose", "combine", "assemble",
            "video", "animation", "simulate",
        ]
        message_lower = message.lower()
        if any(signal in message_lower for signal in director_signals):
            return OrchestratorMode.DIRECTOR

        return OrchestratorMode.STANDARD

    # --- Reasoning Loop ---

    async def _reasoning_loop(
        self,
        llm: LLM,
        messages: list[Message],
        tools: list[ToolDefinition],
        max_rounds: int,
    ) -> dict:
        """
        ReAct-style reasoning loop: Think -> Act -> Observe -> Repeat.

        The loop continues until the LLM produces a final response
        (no more tool calls) or the round limit is reached.
        """
        delegated_runs: list[dict] = []
        model_invocations: list[dict] = []
        rendered_outputs: list[dict] = []
        total_cost = 0
        start_time = time.monotonic()

        await self._emit_cost_event({
            "type": "cost_session_started",
            "estimated_total_minor": 0,
            "budget_ceiling_minor": self._get_budget_ceiling(),
        })

        for round_num in range(1, max_rounds + 1):
            response = await llm.complete(
                messages,
                temperature=0.3,
                max_tokens=4096,
                tools=tools,
                tool_choice="auto" if round_num < max_rounds else None,
            )

            if not response.has_tool_calls:
                duration_ms = int((time.monotonic() - start_time) * 1000)

                await self._emit_cost_event({
                    "type": "cost_session_completed",
                    "total_cost_minor": total_cost,
                    "duration_ms": duration_ms,
                })

                return {
                    "response": response.content,
                    "delegated_runs": delegated_runs,
                    "model_invocations": model_invocations,
                    "rendered_outputs": rendered_outputs,
                    "total_cost_minor": total_cost,
                    "rounds": round_num,
                    "duration_ms": duration_ms,
                    "model": response.model,
                    "provider": response.provider,
                }

            messages.append(Message.assistant(
                response.content or "",
                tool_calls=response.tool_calls,
            ))

            for tc in response.tool_calls:
                tool_result = await self._execute_tool(tc.name, tc.arguments)

                if tc.name == "invoke_helper" and isinstance(tool_result, dict):
                    delegated_runs.append(tool_result)
                    total_cost += tool_result.get("cost_minor", 0)

                if tc.name == "invoke_model" and isinstance(tool_result, dict):
                    model_invocations.append(tool_result)
                    total_cost += tool_result.get("cost_minor", 0)

                if tc.name == "render_output" and isinstance(tool_result, dict):
                    rendered_outputs.append(tool_result)

                messages.append(Message.tool(
                    json.dumps(tool_result, default=str),
                    tool_call_id=tc.id,
                    name=tc.name,
                ))

        duration_ms = int((time.monotonic() - start_time) * 1000)
        return {
            "response": "I reached the maximum number of reasoning rounds. Here's what I accomplished so far.",
            "delegated_runs": delegated_runs,
            "model_invocations": model_invocations,
            "rendered_outputs": rendered_outputs,
            "total_cost_minor": total_cost,
            "rounds": max_rounds,
            "duration_ms": duration_ms,
            "incomplete": True,
        }

    # --- Tool Execution ---

    async def _execute_tool(self, name: str, args: dict[str, Any]) -> Any:
        """Route tool calls to the appropriate handler."""
        handlers = {
            "discover_helpers": self._tool_discover,
            "invoke_helper": self._tool_invoke,
            "invoke_model": self._tool_invoke_model,
            "ask_user": self._tool_ask_user,
            "recall_memory": self._tool_recall,
            "store_memory": self._tool_store,
            "emit_cost_event": self._tool_emit_cost,
            "render_output": self._tool_render_output,
        }
        handler = handlers.get(name)
        if not handler:
            return {"error": f"Unknown tool: {name}"}
        return await handler(args)

    async def _tool_discover(self, args: dict[str, Any]) -> dict:
        """Discover helpers and models in the catalog."""
        runtime = getattr(self, "_temir_runtime", None)
        if runtime and hasattr(runtime, "discover_helpers"):
            return await runtime.discover_helpers(args)

        return {
            "helpers": [
                {
                    "helper_id": "text-summarizer",
                    "model_type": "text-to-text",
                    "description": "Summarize text documents",
                    "cost_minor": 25,
                    "surfaces": ["api", "slack"],
                    "interaction_modes": ["request_response", "streaming"],
                },
                {
                    "helper_id": "technical-drawing-ai",
                    "model_type": "text-to-image",
                    "description": "Generate technical illustrations and CAD-quality drawings",
                    "cost_minor": 120,
                    "surfaces": ["api", "console"],
                    "interaction_modes": ["request_response", "progressive"],
                    "output_types": ["image/svg+xml", "image/png"],
                },
                {
                    "helper_id": "data-visualizer",
                    "model_type": "structured",
                    "description": "Create interactive charts and dashboards from data",
                    "cost_minor": 40,
                    "surfaces": ["api", "console"],
                    "interaction_modes": ["request_response", "interactive"],
                    "output_types": ["application/vnd.temir.chart"],
                },
            ],
            "query": args.get("query", ""),
            "model_type_filter": args.get("model_type"),
            "_mock": True,
        }

    async def _tool_invoke(self, args: dict[str, Any]) -> dict:
        """Invoke a helper as a sub-agent via the Agent Protocol."""
        helper_id = args.get("helper_id", "")
        inputs = args.get("inputs", {})
        budget = args.get("budget_ceiling", 100)

        await self._emit_cost_event({
            "type": "cost_milestone",
            "event": "invocation_started",
            "source_model": helper_id,
        })

        runtime = getattr(self, "_temir_runtime", None)
        if runtime and hasattr(runtime, "delegate_to_agent"):
            from temir.types import DelegationTarget
            target = DelegationTarget(
                helper_id=helper_id,
                budget_ceiling_minor=budget,
            )
            result = await runtime.delegate_to_agent(target, inputs)

            await self._emit_cost_event({
                "type": "cost_milestone",
                "event": "invocation_completed",
                "source_model": helper_id,
                "cost_minor": result.get("cost_minor", 0),
            })

            return result

        mock_cost = 25
        await self._emit_cost_event({
            "type": "cost_milestone",
            "event": "invocation_completed",
            "source_model": helper_id,
            "cost_minor": mock_cost,
        })

        return {
            "status": "succeeded",
            "helper_id": helper_id,
            "outputs": {"result": f"Mock output from {helper_id}"},
            "cost_minor": mock_cost,
            "_mock": True,
        }

    async def _tool_invoke_model(self, args: dict[str, Any]) -> dict:
        """
        Invoke an AI model via the Universal Model Adapter.

        This is the gateway to any AI model on the platform — text-to-image,
        image-to-text, audio, video, 3D, interactive, or any future model type.
        The adapter normalizes the interaction regardless of the model's native protocol.
        """
        model_id = args.get("model_id", "")
        model_input = args.get("input", {})
        adapter_type = args.get("adapter_type", "http")
        budget = args.get("budget_ceiling", 100)
        stream = args.get("stream", False)

        await self._emit_cost_event({
            "type": "cost_milestone",
            "event": "invocation_started",
            "source_model": model_id,
            "adapter_type": adapter_type,
        })

        runtime = getattr(self, "_temir_runtime", None)
        if runtime and hasattr(runtime, "invoke_model"):
            result = await runtime.invoke_model(
                model_id=model_id,
                input_data=model_input,
                adapter_type=adapter_type,
                budget_ceiling_minor=budget,
                stream=stream,
            )

            await self._emit_cost_event({
                "type": "cost_milestone",
                "event": "invocation_completed",
                "source_model": model_id,
                "cost_minor": result.get("cost_minor", 0),
            })

            return result

        mock_cost = 50
        mock_output = self._generate_mock_model_output(model_id, model_input)

        await self._emit_cost_event({
            "type": "cost_milestone",
            "event": "invocation_completed",
            "source_model": model_id,
            "cost_minor": mock_cost,
        })

        return {
            "status": "succeeded",
            "model_id": model_id,
            "adapter_type": adapter_type,
            "output": mock_output,
            "cost_minor": mock_cost,
            "duration_ms": 2500,
            "_mock": True,
        }

    def _generate_mock_model_output(self, model_id: str, model_input: dict) -> dict:
        """Generate appropriate mock output based on model type for local testing."""
        if any(kw in model_id for kw in ["image", "drawing", "visual", "art"]):
            return {
                "content_type": "image/png",
                "data": {"kind": "url", "url": f"https://mock.temir.ai/outputs/{model_id}/result.png"},
                "metadata": {"width": 2048, "height": 2048, "format": "png"},
            }
        if any(kw in model_id for kw in ["video", "animation"]):
            return {
                "content_type": "video/mp4",
                "data": {"kind": "url", "url": f"https://mock.temir.ai/outputs/{model_id}/result.mp4"},
                "metadata": {"duration_seconds": 10, "resolution": "1080p"},
            }
        if any(kw in model_id for kw in ["audio", "speech", "voice"]):
            return {
                "content_type": "audio/wav",
                "data": {"kind": "url", "url": f"https://mock.temir.ai/outputs/{model_id}/result.wav"},
                "metadata": {"duration_seconds": 30, "sample_rate": 44100},
            }
        if any(kw in model_id for kw in ["3d", "mesh", "model"]):
            return {
                "content_type": "model/gltf+json",
                "data": {"kind": "url", "url": f"https://mock.temir.ai/outputs/{model_id}/result.gltf"},
                "metadata": {"vertices": 50000, "format": "gltf"},
            }
        return {
            "content_type": "application/json",
            "data": {"kind": "inline", "value": f"Mock result from {model_id}"},
        }

    async def _tool_ask_user(self, args: dict[str, Any]) -> dict:
        """Ask the user a question via interaction streams."""
        question = args.get("question", "")
        options = args.get("options")

        response = await self.clarify(question, options)
        return {"user_response": response}

    async def _tool_recall(self, args: dict[str, Any]) -> dict:
        """Recall relevant context from memory."""
        query = args.get("query", "")
        namespace = args.get("namespace", "task-history")

        if namespace == "preferences":
            value = await self.preferences.get(query)
            return {"found": value is not None, "value": value}
        elif namespace == "learned-workflows":
            results = await self.learned_workflows.search(query, limit=3)
            return {"results": results}
        else:
            results = await self.task_history.search(query, limit=5)
            return {"results": results}

    async def _tool_store(self, args: dict[str, Any]) -> dict:
        """Store a learned pattern or preference."""
        namespace = args.get("namespace", "preferences")
        key = args.get("key", "")
        value = args.get("value")

        if namespace == "preferences":
            await self.preferences.set(key, value)
        elif namespace == "learned-workflows":
            await self.learned_workflows.set(key, value)
        else:
            await self.task_history.set(key, value)

        return {"stored": True, "namespace": namespace, "key": key}

    async def _tool_emit_cost(self, args: dict[str, Any]) -> dict:
        """Emit a cost event to the live receipt stream."""
        await self._emit_cost_event(args)
        return {"emitted": True}

    async def _tool_render_output(self, args: dict[str, Any]) -> dict:
        """
        Register an output for rendering to the user.

        The render engine determines the best presentation based on
        content type, surface, and user preferences.
        """
        content_type = args.get("content_type", "text/plain")
        data = args.get("data", {})
        render_mode = args.get("render_mode", "auto")
        label = args.get("label", "")
        source_model = args.get("source_model", "")

        runtime = getattr(self, "_temir_runtime", None)
        if runtime and hasattr(runtime, "render_output"):
            return await runtime.render_output(
                content_type=content_type,
                data=data,
                render_mode=render_mode,
                label=label,
                source_model=source_model,
            )

        return {
            "rendered": True,
            "content_type": content_type,
            "render_mode": render_mode,
            "label": label,
            "source_model": source_model,
            "_mock": True,
        }

    # --- Internal Helpers ---

    async def _emit_cost_event(self, event: dict) -> None:
        """Emit a cost event to the live receipt stream."""
        runtime = getattr(self, "_temir_runtime", None)
        if runtime and hasattr(runtime, "emit_cost_event"):
            await runtime.emit_cost_event(event)
        else:
            logger.debug("Cost event (mock): %s", json.dumps(event, default=str))

    def _get_budget_ceiling(self) -> int:
        """Get the budget ceiling for this run."""
        runtime = getattr(self, "_temir_runtime", None)
        if runtime and hasattr(runtime, "budget_ceiling_minor"):
            return runtime.budget_ceiling_minor
        return 500

    # --- Tool Definitions ---

    def _build_tools(self, mode: OrchestratorMode = OrchestratorMode.STANDARD) -> list[ToolDefinition]:
        """Build tool definitions for the LLM based on operating mode."""
        tools = [
            ToolDefinition(
                name="discover_helpers",
                description=(
                    "Search the Temir marketplace for helpers and AI models that can handle a specific task. "
                    "Returns a list of matching helpers with their capabilities, costs, model types, and supported output formats."
                ),
                parameters=[
                    ToolParameter(name="query", description="What capability or task are you looking for?"),
                    ToolParameter(name="category", description="Optional category filter", required=False),
                    ToolParameter(name="model_type", description="Filter by model type (text-to-text, text-to-image, etc.)", required=False),
                    ToolParameter(name="output_type", description="Filter by output type (image/png, video/mp4, etc.)", required=False),
                    ToolParameter(name="max_cost_minor", type="number", description="Maximum cost per run in minor units", required=False),
                ],
            ),
            ToolDefinition(
                name="invoke_helper",
                description=(
                    "Delegate a task to a specific helper. The helper runs as a sub-agent with scoped permissions "
                    "and budget. Returns the helper's output and a signed receipt."
                ),
                parameters=[
                    ToolParameter(name="helper_id", description="The helper to invoke (must be discovered first)"),
                    ToolParameter(name="inputs", type="object", description="Input data for the helper"),
                    ToolParameter(name="budget_ceiling", type="number", description="Maximum cost in minor units for this delegation", required=False),
                ],
            ),
            ToolDefinition(
                name="invoke_model",
                description=(
                    "Invoke an AI model via the Universal Model Adapter. Use this for any AI model on the platform "
                    "regardless of its type — text-to-image, image-to-text, audio, video, 3D, interactive, or any "
                    "future model type. The adapter normalizes the interaction."
                ),
                parameters=[
                    ToolParameter(name="model_id", description="The model to invoke (must be discovered first)"),
                    ToolParameter(name="input", type="object", description="Input data for the model"),
                    ToolParameter(name="adapter_type", description="Adapter protocol: http, streaming, websocket, async_job, etc.", required=False),
                    ToolParameter(name="budget_ceiling", type="number", description="Maximum cost in minor units", required=False),
                    ToolParameter(name="stream", type="boolean", description="Whether to stream intermediate results", required=False),
                ],
            ),
            ToolDefinition(
                name="ask_user",
                description=(
                    "Ask the user a question when you need clarification, confirmation, or a choice. "
                    "Use this before taking uncertain or high-impact actions."
                ),
                parameters=[
                    ToolParameter(name="question", description="The question to ask"),
                    ToolParameter(name="options", type="array", description="Optional list of choices for the user", required=False),
                ],
            ),
            ToolDefinition(
                name="recall_memory",
                description=(
                    "Retrieve relevant context from memory. Use this to check for user preferences, "
                    "past task patterns, or learned workflows."
                ),
                parameters=[
                    ToolParameter(name="query", description="What to search for"),
                    ToolParameter(
                        name="namespace",
                        description="Which memory namespace to search",
                        enum=["preferences", "task-history", "learned-workflows"],
                        required=False,
                    ),
                ],
            ),
            ToolDefinition(
                name="store_memory",
                description="Save a learned pattern, user preference, or workflow for future use.",
                parameters=[
                    ToolParameter(name="key", description="Memory key"),
                    ToolParameter(name="value", type="object", description="Value to store"),
                    ToolParameter(
                        name="namespace",
                        description="Which namespace to store in",
                        enum=["preferences", "task-history", "learned-workflows"],
                        required=False,
                    ),
                ],
            ),
        ]

        if mode == OrchestratorMode.DIRECTOR:
            tools.extend([
                ToolDefinition(
                    name="render_output",
                    description=(
                        "Register an output for rendering to the user. The render engine automatically determines "
                        "the best presentation (interactive viewer, progressive image, streaming text, etc.) based "
                        "on content type and the user's surface. Use this in director mode to compose multi-model outputs."
                    ),
                    parameters=[
                        ToolParameter(name="content_type", description="MIME type of the output (image/png, video/mp4, model/gltf+json, etc.)"),
                        ToolParameter(name="data", type="object", description="Output data (inline value or URL reference)"),
                        ToolParameter(name="render_mode", description="Render mode hint: auto, static, streaming, progressive, interactive, reactive, composite", required=False),
                        ToolParameter(name="label", description="Human-readable label for this output", required=False),
                        ToolParameter(name="source_model", description="Which model produced this output", required=False),
                    ],
                ),
                ToolDefinition(
                    name="emit_cost_event",
                    description=(
                        "Emit a cost event to the live receipt stream. Use this to keep the user informed about "
                        "real-time cost accumulation during director mode orchestration."
                    ),
                    parameters=[
                        ToolParameter(name="type", description="Event type: cost_tick, cost_estimate, cost_warning"),
                        ToolParameter(name="source_model", description="Which model is generating this cost", required=False),
                        ToolParameter(name="cumulative_minor", type="number", description="Total cost so far", required=False),
                        ToolParameter(name="delta_minor", type="number", description="Cost since last event", required=False),
                        ToolParameter(name="message", description="Human-readable cost message", required=False),
                    ],
                ),
            ])

        return tools
