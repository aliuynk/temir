"""
First helper template — a practical starter you can copy to create production helpers.

Demonstrates:
- Layer 1 (interaction streams): @interaction
- Layer 2 (agent protocol): @delegate
- Layer 3 (memory): memory()

Usage:
    cd examples/agents
    temir test --module first_helper_template --agent first-helper-starter \
        --inputs @first_helper_inputs.json
"""

from __future__ import annotations

import hashlib

from temir import Agent, delegate, interaction, memory


@Agent(
    name="first-helper-starter",
    description="Starter helper that plans a task, asks clarification when needed, and returns a structured result.",
    version="1.0.0",
    pricing={"model": "per_run", "amount_minor": 50},
    surfaces=["api", "slack", "hosted", "embed"],
    categories=["starter", "productivity", "template"],
    agentic=True,
    delegation_enabled=True,
    delegation_max_depth=1,
    delegation_allowed_helpers=["text-summarizer"],
    feedback_enabled=True,
    feedback_types=["thumbs", "text", "correction"],
)
class FirstHelperStarter:
    """Starter helper for your first production deployment."""

    preferences = memory(scope="user", namespace="preferences", max_entries=100)
    task_patterns = memory(scope="tenant", namespace="task-patterns", max_entries=500, ttl=7776000)

    @interaction(
        trigger="on_ambiguity",
        timeout=300,
        responder="human",
        priority="normal",
        label="Clarify Request",
        description="I need one more detail before continuing.",
    )
    async def clarify_request(self, question: str, options: list[str] | None = None) -> dict:
        payload: dict[str, object] = {"question": question}
        if options:
            payload["options"] = options
        return payload

    @delegate(helper="text-summarizer", budget_ceiling=25)
    async def summarize_text(self, text: str, max_length: int = 160) -> dict:
        return {"text": text, "max_length": max_length, "style": "professional"}

    async def run(
        self,
        task: str,
        context: str = "",
        output_style: str = "",
    ) -> dict:
        """
        Execute a simple helper flow with interaction, delegation, and memory.

        Args:
            task: The user request.
            context: Optional details that improve execution quality.
            output_style: Optional style preference (brief, professional, technical, casual).
        """
        saved_style = await self.preferences.get("output_style")
        style = output_style or saved_style or "professional"

        if output_style and output_style != saved_style:
            await self.preferences.set("output_style", output_style)

        details = context.strip()
        if len(details) < 10:
            answer = await self.clarify_request(
                "I can execute this better with more context. What should I optimize for?",
                ["speed", "quality", "cost"],
            )
            selected = answer.get("answer") if isinstance(answer, dict) else None
            if isinstance(selected, str) and selected:
                details = f"Optimization preference: {selected}"
            elif not details:
                details = "No extra context provided."

        summary_source = f"Task: {task}\nContext: {details}\nPreferred style: {style}"
        summary = await self.summarize_text(summary_source, max_length=180)

        result = {
            "status": "ready",
            "task": task,
            "style": style,
            "plan": [
                "Validate inputs and constraints",
                "Execute helper logic",
                "Return result with receipt metadata",
            ],
            "context_used": details,
            "summary": summary.get("summary", ""),
            "next_action": "Run approved. Continue to execution in production workflow.",
        }

        # Store a lightweight reusable pattern for future tasks.
        pattern_key = f"task_{hashlib.sha1(task.encode('utf-8')).hexdigest()[:12]}"
        await self.task_patterns.set(pattern_key, {"task": task, "style": style, "result": result})

        return result
