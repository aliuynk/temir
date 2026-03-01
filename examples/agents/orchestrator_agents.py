"""
Orchestrator agents — demonstrate agent-to-agent delegation.

These agents compose multiple primitive agents via the Agent Protocol,
with cascading budgets, scoped tokens, and chained receipts.

Usage:
    temir test --module orchestrator_agents --agent report-generator \
        --inputs '{"topic": "Q4 2025 Revenue Analysis", "data_source": "sales_data.csv"}'
"""

from temir import Agent, delegate, interaction, memory


@Agent(
    name="report-generator",
    description="Generate comprehensive reports by orchestrating multiple analysis agents.",
    version="1.0.0",
    pricing={"model": "per_run", "amount_minor": 200},
    surfaces=["api", "hosted"],
    categories=["reports", "analysis", "orchestration"],
    delegation_enabled=True,
    delegation_max_depth=2,
    delegation_allowed_helpers=["text-summarizer", "sentiment-analyzer", "csv-analyzer"],
    feedback_enabled=True,
)
class ReportGenerator:
    """Orchestrate multiple agents to generate comprehensive reports."""

    templates = memory(scope="tenant", namespace="report-templates", max_entries=50)

    @delegate(helper="text-summarizer", budget_ceiling=50)
    async def summarize(self, text: str, max_length: int = 300) -> dict:
        """Summarize text using the text-summarizer agent."""
        return {"text": text, "max_length": max_length}

    @delegate(helper="sentiment-analyzer", budget_ceiling=30)
    async def analyze_sentiment(self, text: str) -> dict:
        """Analyze sentiment using the sentiment-analyzer agent."""
        return {"text": text}

    @interaction(
        trigger="always",
        timeout=300,
        responder="human",
        priority="normal",
        label="Confirm Report Structure",
        description="Review the proposed report structure before generation.",
    )
    async def confirm_structure(self, proposed_sections: list[str]) -> dict:
        """Does this report structure look right?"""
        return {"sections": proposed_sections}

    async def run(self, topic: str, data_source: str = "", style: str = "executive") -> dict:
        # Check for saved template
        template = await self.templates.get(f"{topic[:30]}_{style}")

        # Propose report structure
        sections = template or [
            "Executive Summary",
            "Key Findings",
            "Detailed Analysis",
            "Sentiment Overview",
            "Recommendations",
        ]

        # Ask for human approval of structure
        confirmed = await self.confirm_structure(sections)
        if isinstance(confirmed, dict) and "sections" in confirmed:
            sections = confirmed["sections"]

        # Delegate analysis work to sub-agents
        source_text = f"Analysis of {topic}. Data source: {data_source}. " * 20

        summary_result = await self.summarize(source_text, max_length=500)
        sentiment_result = await self.analyze_sentiment(source_text)

        # Save template for future use
        await self.templates.set(f"{topic[:30]}_{style}", sections)

        report = {
            "title": topic,
            "style": style,
            "sections": sections,
            "executive_summary": summary_result.get("summary", ""),
            "sentiment": {
                "polarity": sentiment_result.get("polarity", "neutral"),
                "score": sentiment_result.get("score", 0),
            },
            "data_source": data_source,
            "generated_by": "report-generator@1.0.0",
        }

        return report


@Agent(
    name="content-pipeline",
    description="End-to-end content creation pipeline: generate, analyze, review, and publish.",
    version="1.0.0",
    pricing={"model": "per_run", "amount_minor": 300},
    surfaces=["api", "slack", "hosted"],
    categories=["content", "pipeline", "orchestration"],
    delegation_enabled=True,
    delegation_max_depth=2,
    delegation_allowed_helpers=["text-summarizer", "sentiment-analyzer", "content-reviewer"],
)
class ContentPipeline:
    """Full content pipeline with multi-agent orchestration."""

    @delegate(helper="text-summarizer", budget_ceiling=50)
    async def create_summary(self, text: str) -> dict:
        """Create an executive summary."""
        return {"text": text, "max_length": 150, "style": "engaging"}

    @delegate(helper="sentiment-analyzer", budget_ceiling=30)
    async def check_tone(self, text: str) -> dict:
        """Verify the content has the right tone."""
        return {"text": text}

    @delegate(helper="content-reviewer", budget_ceiling=100)
    async def review(self, content: str) -> dict:
        """Get human review and approval."""
        return {"content": content, "content_type": "blog_post"}

    @interaction(
        trigger="on_error",
        timeout=600,
        responder="human",
        priority="high",
        label="Content Rejected",
        description="The content was rejected during review. How should we proceed?",
    )
    async def handle_rejection(self, feedback: dict) -> dict:
        """Content review failed. What should we do?"""
        return feedback

    async def run(self, draft_content: str, target_audience: str = "general") -> dict:
        # Step 1: Create summary
        summary = await self.create_summary(draft_content)

        # Step 2: Check tone
        tone = await self.check_tone(draft_content)
        tone_ok = tone.get("polarity") != "negative"

        # Step 3: Review (with potential rejection handling)
        review_result = await self.review(draft_content)

        if not review_result.get("approved", False):
            recovery = await self.handle_rejection({
                "review": review_result,
                "tone_analysis": tone,
            })
            return {
                "status": "needs_revision",
                "summary": summary.get("summary", ""),
                "tone": tone,
                "review": review_result,
                "recovery_action": recovery,
            }

        return {
            "status": "approved",
            "summary": summary.get("summary", ""),
            "tone": tone,
            "review": review_result,
            "target_audience": target_audience,
            "ready_to_publish": True,
        }
