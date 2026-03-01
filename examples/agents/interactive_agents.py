"""
Interactive agents — demonstrate mid-run human/agent interaction.

These agents pause execution to ask for clarification, confirmation,
or approval before proceeding.

Usage:
    temir test --module interactive_agents --agent data-classifier \
        --inputs '{"data": "Q4 revenue report for ACME Corp"}'
"""

from temir import Agent, interaction, memory


@Agent(
    name="data-classifier",
    description="Classify data into categories with human confirmation for uncertain cases.",
    version="1.0.0",
    pricing={"model": "per_run", "amount_minor": 30},
    surfaces=["api", "slack", "hosted"],
    categories=["data", "classification", "ai"],
    feedback_enabled=True,
    feedback_types=["thumbs", "correction"],
)
class DataClassifier:
    """Classify data with human-in-the-loop for uncertain cases."""

    learned = memory(scope="tenant", namespace="classification-rules", max_entries=500)

    @interaction(
        trigger="on_ambiguity",
        timeout=600,
        responder="human",
        priority="normal",
        label="Confirm Classification",
        description="Multiple categories match. Please select the correct one.",
    )
    async def confirm_classification(self, candidates: list[dict]) -> dict:
        """Which category best fits this data?"""
        return {
            "type": "enum",
            "options": candidates,
            "context": "The classifier found multiple potential matches.",
        }

    async def run(self, data: str, categories: list[str] | None = None) -> dict:
        if categories is None:
            categories = ["finance", "operations", "marketing", "engineering", "legal", "hr"]

        # Check if we have a learned classification for similar data
        cached = await self.learned.get(data[:50])
        if cached:
            return {
                "category": cached["category"],
                "confidence": cached["confidence"],
                "source": "memory",
            }

        # Simplified classification logic
        data_lower = data.lower()
        scores = {}
        keywords = {
            "finance": ["revenue", "budget", "invoice", "payment", "cost", "profit"],
            "operations": ["process", "workflow", "supply", "logistics", "operations"],
            "marketing": ["campaign", "brand", "social", "content", "engagement"],
            "engineering": ["code", "deploy", "architecture", "api", "system"],
            "legal": ["contract", "compliance", "regulation", "policy", "agreement"],
            "hr": ["hiring", "employee", "benefits", "performance", "culture"],
        }

        for cat in categories:
            cat_keywords = keywords.get(cat, [])
            scores[cat] = sum(1 for kw in cat_keywords if kw in data_lower)

        sorted_cats = sorted(scores.items(), key=lambda x: x[1], reverse=True)
        top = sorted_cats[0]
        runner_up = sorted_cats[1] if len(sorted_cats) > 1 else (None, 0)

        # If ambiguous (top two are close), ask for human confirmation
        if top[1] > 0 and runner_up[1] > 0 and top[1] - runner_up[1] <= 1:
            candidates = [
                {"value": cat, "label": f"{cat} (score: {score})"}
                for cat, score in sorted_cats[:3]
                if score > 0
            ]
            chosen = await self.confirm_classification(candidates)
            category = chosen.get("value", top[0]) if isinstance(chosen, dict) else top[0]
            confidence = 0.95  # Human-confirmed

            await self.learned.set(data[:50], {"category": category, "confidence": confidence})
            return {"category": category, "confidence": confidence, "source": "human_confirmed"}

        confidence = min(top[1] / 3, 1.0) if top[1] > 0 else 0.1
        category = top[0]

        if confidence >= 0.7:
            await self.learned.set(data[:50], {"category": category, "confidence": confidence})

        return {"category": category, "confidence": round(confidence, 2), "source": "auto"}


@Agent(
    name="content-reviewer",
    description="Review content quality and request edits or approve for publication.",
    version="1.0.0",
    pricing={"model": "per_run", "amount_minor": 50},
    surfaces=["api", "slack", "hosted"],
    categories=["content", "review", "quality"],
)
class ContentReviewer:
    """Review content and provide approval or feedback."""

    @interaction(
        trigger="always",
        timeout=1800,
        responder="human",
        priority="high",
        requires_approval=True,
        label="Approve Content",
        description="Review this content and approve or request changes.",
    )
    async def approve_content(self, content_summary: dict) -> dict:
        """Is this content ready for publication?"""
        return content_summary

    @interaction(
        trigger="conditional",
        timeout=900,
        responder="human",
        priority="normal",
        label="Request Edits",
        description="Content needs changes. Please provide edit instructions.",
    )
    async def request_edits(self, issues: list[str]) -> dict:
        """What changes should be made?"""
        return {"issues": issues}

    async def run(self, content: str, content_type: str = "article") -> dict:
        # Analyze content quality
        word_count = len(content.split())
        has_title = content.strip().startswith("#") or content[0].isupper()
        sentence_count = content.count(".") + content.count("!") + content.count("?")
        avg_sentence_length = word_count / max(sentence_count, 1)

        issues = []
        if word_count < 50:
            issues.append("Content is too short (< 50 words)")
        if avg_sentence_length > 30:
            issues.append("Sentences are too long (avg > 30 words)")
        if not has_title:
            issues.append("Missing title or heading")

        quality_score = 1.0
        quality_score -= len(issues) * 0.2

        review_summary = {
            "word_count": word_count,
            "sentence_count": sentence_count,
            "quality_score": round(max(quality_score, 0), 2),
            "issues": issues,
            "content_preview": content[:200] + "..." if len(content) > 200 else content,
        }

        if issues:
            edit_response = await self.request_edits(issues)
            review_summary["edit_requested"] = True
            review_summary["edit_instructions"] = edit_response

        approval = await self.approve_content(review_summary)
        approved = approval.get("approved", False) if isinstance(approval, dict) else True

        return {
            "approved": approved,
            "review": review_summary,
            "content_type": content_type,
        }
