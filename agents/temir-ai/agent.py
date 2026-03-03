"""
Temir AI — the universal orchestrator agent.

Temir AI is the flagship agent on the Temir platform. It sits on top of the
entire marketplace, orchestrating installed helpers on behalf of users across
any surface (Slack, Telegram, Web, API).

It doesn't do one task — it understands what the user needs, discovers the
right helpers, delegates work via the Agent Protocol, asks for clarification
when uncertain, and remembers preferences across sessions.

Model selection is user-driven: OpenAI, Anthropic Claude, Google Gemini,
Moonshot Kimi, DeepSeek, or any OpenAI-compatible endpoint.

Usage:
    temir test --module agent --agent temir-ai \
        --inputs '{"message": "Summarize last months invoices and post to Slack"}'

Deployment:
    temir deploy --module agent
"""

from __future__ import annotations

import json
import logging
from typing import Any

from temir import Agent, interaction, memory, delegate
from temir.llm import LLM, Message, ToolDefinition, ToolParameter

logger = logging.getLogger("temir.ai")

SYSTEM_PROMPT = """\
You are Temir AI, the intelligent orchestrator for the Temir platform.

Your role:
- Understand what the user wants to accomplish.
- Discover and invoke the right helpers (agents) from the installed catalog.
- Ask for clarification when the request is ambiguous.
- Ask for approval before taking high-impact actions.
- Remember user preferences and learned patterns across sessions.
- Always be transparent about what you're doing and what it costs.

You have access to the following tools:
- discover_helpers: Search the catalog for helpers matching a need.
- invoke_helper: Delegate a task to a specific helper.
- ask_user: Ask the user for clarification or approval.
- recall_memory: Retrieve relevant context from memory.
- store_memory: Save a learned pattern or preference.

Guidelines:
- Never fabricate helper names. Only invoke helpers you discover from the catalog.
- Always check budget before delegating. Report costs transparently.
- If a task requires multiple helpers, plan the sequence and explain it before executing.
- Respect the user's preferred communication style (formal, casual, technical).
- When uncertain, ask — don't guess.
"""


@Agent(
    name="temir-ai",
    description="Your AI assistant on Temir. Orchestrates any installed helper on your behalf.",
    version="0.1.0",
    pricing={"model": "per_run", "amount_minor": 50},
    surfaces=["api", "slack", "hosted", "embed"],
    categories=["assistant", "orchestrator", "ai"],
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
    """Your AI assistant on Temir. Orchestrates any installed helper on your behalf."""

    preferences = memory(scope="user", namespace="preferences", max_entries=200)
    task_history = memory(scope="tenant", namespace="task-history", max_entries=5000, ttl=7776000)
    learned_workflows = memory(scope="tenant", namespace="learned-workflows", max_entries=500)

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
        description="Here's my plan. Should I proceed?",
    )
    async def confirm_plan(self, plan: dict) -> dict:
        """Present the execution plan for approval."""
        return plan

    async def run(
        self,
        message: str,
        model_provider: str = "openai",
        model_name: str = "",
        session_id: str = "",
    ) -> dict:
        """
        Process a user message through the reasoning loop.

        Args:
            message: The user's request in natural language.
            model_provider: LLM provider (openai, anthropic, gemini, kimi, deepseek).
            model_name: Specific model name (empty = provider default).
            session_id: Optional session ID for conversation continuity.
        """
        # Load user preferences
        preferred_provider = await self.preferences.get("model_provider")
        preferred_model = await self.preferences.get("model_name")
        preferred_style = await self.preferences.get("communication_style") or "professional"

        provider = model_provider or preferred_provider or "openai"
        model = model_name or preferred_model or ""

        # Save preferences if explicitly provided
        if model_provider and model_provider != preferred_provider:
            await self.preferences.set("model_provider", model_provider)
        if model_name and model_name != preferred_model:
            await self.preferences.set("model_name", model_name)

        # Check for learned workflows
        workflow = await self.learned_workflows.search(message, limit=1)
        workflow_hint = ""
        if workflow:
            workflow_hint = f"\n\nI've handled similar requests before. Previous approach: {json.dumps(workflow[0].get('value', {}))}"

        # Build conversation
        messages = [
            Message.system(SYSTEM_PROMPT + workflow_hint),
            Message.user(message),
        ]

        tools = self._build_tools()

        async with LLM(provider=provider, model=model or None) as llm:
            result = await self._reasoning_loop(llm, messages, tools, max_rounds=10)

        # Store task in history
        await self.task_history.set(
            f"task_{hash(message) % 100000}",
            {"message": message, "result": result, "provider": provider},
        )

        return result

    async def _reasoning_loop(
        self,
        llm: LLM,
        messages: list[Message],
        tools: list[ToolDefinition],
        max_rounds: int,
    ) -> dict:
        """
        ReAct-style reasoning loop: Think → Act → Observe → Repeat.

        The loop continues until the LLM produces a final response
        (no more tool calls) or the round limit is reached.
        """
        delegated_runs: list[dict] = []
        total_cost = 0

        for round_num in range(1, max_rounds + 1):
            response = await llm.complete(
                messages,
                temperature=0.3,
                max_tokens=4096,
                tools=tools,
                tool_choice="auto" if round_num < max_rounds else None,
            )

            if not response.has_tool_calls:
                return {
                    "response": response.content,
                    "delegated_runs": delegated_runs,
                    "total_cost_minor": total_cost,
                    "rounds": round_num,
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

                messages.append(Message.tool(
                    json.dumps(tool_result, default=str),
                    tool_call_id=tc.id,
                    name=tc.name,
                ))

        return {
            "response": "I reached the maximum number of reasoning rounds. Here's what I accomplished so far.",
            "delegated_runs": delegated_runs,
            "total_cost_minor": total_cost,
            "rounds": max_rounds,
            "incomplete": True,
        }

    async def _execute_tool(self, name: str, args: dict[str, Any]) -> Any:
        """Route tool calls to the appropriate handler."""
        handlers = {
            "discover_helpers": self._tool_discover,
            "invoke_helper": self._tool_invoke,
            "ask_user": self._tool_ask_user,
            "recall_memory": self._tool_recall,
            "store_memory": self._tool_store,
        }
        handler = handlers.get(name)
        if not handler:
            return {"error": f"Unknown tool: {name}"}
        return await handler(args)

    async def _tool_discover(self, args: dict[str, Any]) -> dict:
        """Discover helpers in the catalog."""
        # In platform execution, this calls the catalog API.
        # In local testing, returns mock data.
        runtime = getattr(self, "_temir_runtime", None)
        if runtime and hasattr(runtime, "discover_helpers"):
            return await runtime.discover_helpers(args)

        return {
            "helpers": [
                {
                    "helper_id": "text-summarizer",
                    "description": "Summarize text",
                    "cost_minor": 25,
                    "surfaces": ["api", "slack"],
                },
                {
                    "helper_id": "sentiment-analyzer",
                    "description": "Analyze sentiment",
                    "cost_minor": 15,
                    "surfaces": ["api", "slack"],
                },
            ],
            "query": args.get("query", ""),
            "_mock": True,
        }

    async def _tool_invoke(self, args: dict[str, Any]) -> dict:
        """Invoke a helper as a sub-agent."""
        helper_id = args.get("helper_id", "")
        inputs = args.get("inputs", {})
        budget = args.get("budget_ceiling", 100)

        runtime = getattr(self, "_temir_runtime", None)
        if runtime and hasattr(runtime, "delegate_to_agent"):
            from temir.types import DelegationTarget
            target = DelegationTarget(
                helper_id=helper_id,
                budget_ceiling_minor=budget,
            )
            return await runtime.delegate_to_agent(target, inputs)

        return {
            "status": "succeeded",
            "helper_id": helper_id,
            "outputs": {"result": f"Mock output from {helper_id}"},
            "cost_minor": 25,
            "_mock": True,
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

    def _build_tools(self) -> list[ToolDefinition]:
        """Build tool definitions for the LLM."""
        return [
            ToolDefinition(
                name="discover_helpers",
                description="Search the Temir marketplace for helpers that can handle a specific task. Returns a list of matching helpers with their capabilities and costs.",
                parameters=[
                    ToolParameter(name="query", description="What capability or task are you looking for?"),
                    ToolParameter(name="category", description="Optional category filter", required=False),
                    ToolParameter(name="max_cost_minor", type="number", description="Maximum cost per run in minor units", required=False),
                ],
            ),
            ToolDefinition(
                name="invoke_helper",
                description="Delegate a task to a specific helper. The helper runs as a sub-agent with scoped permissions and budget. Returns the helper's output and a signed receipt.",
                parameters=[
                    ToolParameter(name="helper_id", description="The helper to invoke (must be discovered first)"),
                    ToolParameter(name="inputs", type="object", description="Input data for the helper"),
                    ToolParameter(name="budget_ceiling", type="number", description="Maximum cost in minor units for this delegation", required=False),
                ],
            ),
            ToolDefinition(
                name="ask_user",
                description="Ask the user a question when you need clarification, confirmation, or a choice. Use this before taking uncertain or high-impact actions.",
                parameters=[
                    ToolParameter(name="question", description="The question to ask"),
                    ToolParameter(name="options", type="array", description="Optional list of choices for the user", required=False),
                ],
            ),
            ToolDefinition(
                name="recall_memory",
                description="Retrieve relevant context from memory. Use this to check for user preferences, past task patterns, or learned workflows.",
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
