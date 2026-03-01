"""
Adaptive agents — demonstrate memory and learning across runs.

These agents remember context, learn from corrections, and improve
their behavior over time for each tenant/user.

Usage:
    temir test --module adaptive_agents --agent smart-classifier \
        --inputs '{"text": "Q4 revenue projection for next quarter"}'
"""

from temir import Agent, interaction, memory


@Agent(
    name="smart-classifier",
    description="Classifier that learns from corrections and improves accuracy over time.",
    version="1.0.0",
    pricing={"model": "per_run", "amount_minor": 20},
    surfaces=["api", "slack"],
    categories=["classification", "ai", "adaptive"],
    feedback_enabled=True,
    feedback_types=["thumbs", "correction"],
    feedback_adaptive=True,
    context_sources=["run_history", "feedback_history"],
    max_context_tokens=4096,
)
class SmartClassifier:
    """A classifier that gets smarter with every correction."""

    learned = memory(scope="tenant", namespace="learned-mappings", max_entries=2000)
    stats = memory(scope="tenant", namespace="accuracy-stats", max_entries=100)

    @interaction(
        trigger="on_ambiguity",
        timeout=300,
        responder="human",
        priority="normal",
        label="Classify This Item",
        description="The classifier is uncertain. Please select the correct category.",
    )
    async def ask_human(self, candidates: list[dict]) -> dict:
        """Which category is correct?"""
        return {"type": "enum", "options": candidates}

    async def run(self, text: str, categories: list[str] | None = None) -> dict:
        if categories is None:
            categories = [
                "question", "request", "complaint", "feedback",
                "bug_report", "feature_request", "general",
            ]

        # Phase 1: Check learned mappings (memory from past corrections)
        text_key = text.lower().strip()[:100]
        learned_result = await self.learned.get(text_key)

        if learned_result and learned_result.get("confidence", 0) >= 0.85:
            # High-confidence learned mapping — use it directly
            total = await self.stats.get("total_runs") or 0
            await self.stats.set("total_runs", total + 1)

            memory_hits = await self.stats.get("memory_hits") or 0
            await self.stats.set("memory_hits", memory_hits + 1)

            return {
                "category": learned_result["category"],
                "confidence": learned_result["confidence"],
                "source": "learned",
                "learning_stats": {
                    "total_runs": total + 1,
                    "memory_hit_rate": round((memory_hits + 1) / (total + 1), 2),
                },
            }

        # Phase 2: Rule-based classification
        text_lower = text.lower()
        scores: dict[str, float] = {}

        patterns = {
            "question": ["?", "how", "what", "when", "where", "why", "can you", "could you"],
            "request": ["please", "need", "want", "require", "would like", "requesting"],
            "complaint": ["issue", "problem", "broken", "doesn't work", "frustrated", "unacceptable"],
            "feedback": ["suggest", "idea", "improve", "love", "great", "feedback"],
            "bug_report": ["bug", "error", "crash", "exception", "broken", "regression"],
            "feature_request": ["feature", "add", "implement", "support", "enhancement", "wish"],
            "general": [],
        }

        for cat in categories:
            cat_patterns = patterns.get(cat, [])
            score = sum(1 for p in cat_patterns if p in text_lower)
            if cat_patterns:
                scores[cat] = score / len(cat_patterns)
            else:
                scores[cat] = 0.1

        sorted_scores = sorted(scores.items(), key=lambda x: x[1], reverse=True)
        top_category = sorted_scores[0][0]
        top_score = sorted_scores[0][1]
        runner_up_score = sorted_scores[1][1] if len(sorted_scores) > 1 else 0

        # Phase 3: If uncertain, ask human (interaction)
        if top_score < 0.5 or (top_score - runner_up_score) < 0.15:
            candidates = [
                {"value": cat, "label": f"{cat} ({round(score * 100)}%)"}
                for cat, score in sorted_scores[:4]
                if score > 0
            ]

            if candidates:
                chosen = await self.ask_human(candidates)
                category = chosen.get("value", top_category) if isinstance(chosen, dict) else top_category
                confidence = 0.95

                # Learn from this human decision
                await self.learned.set(text_key, {
                    "category": category,
                    "confidence": confidence,
                    "source": "human",
                })

                total = await self.stats.get("total_runs") or 0
                await self.stats.set("total_runs", total + 1)
                human_assists = await self.stats.get("human_assists") or 0
                await self.stats.set("human_assists", human_assists + 1)

                return {
                    "category": category,
                    "confidence": confidence,
                    "source": "human_confirmed",
                }

        # Phase 4: Auto-classify with medium/high confidence
        confidence = round(min(top_score * 1.5, 0.95), 2)

        if confidence >= 0.7:
            existing = await self.learned.get(text_key)
            existing_conf = existing.get("confidence", 0) if existing else 0
            if confidence > existing_conf:
                await self.learned.set(text_key, {
                    "category": top_category,
                    "confidence": confidence,
                    "source": "auto",
                })

        total = await self.stats.get("total_runs") or 0
        await self.stats.set("total_runs", total + 1)

        return {
            "category": top_category,
            "confidence": confidence,
            "source": "auto",
        }


@Agent(
    name="personalized-assistant",
    description="An assistant that remembers your preferences and adapts to your style.",
    version="1.0.0",
    pricing={"model": "per_run", "amount_minor": 50},
    surfaces=["api", "slack", "hosted"],
    categories=["assistant", "ai", "adaptive"],
    feedback_enabled=True,
    feedback_types=["thumbs", "text"],
    feedback_adaptive=True,
    context_sources=["run_history", "feedback_history", "interaction_history"],
)
class PersonalizedAssistant:
    """An assistant that gets better the more you use it."""

    preferences = memory(scope="user", namespace="preferences", max_entries=100, ttl=7776000)
    knowledge = memory(scope="tenant", namespace="knowledge-base", max_entries=5000)

    @interaction(
        trigger="on_ambiguity",
        timeout=120,
        responder="human",
        priority="low",
        label="Preference Check",
        description="I want to learn your preferences. Can you help?",
    )
    async def learn_preference(self, question: str, options: list[str]) -> dict:
        """What do you prefer?"""
        return {"question": question, "options": options}

    async def run(self, request: str, context: str = "") -> dict:
        # Load user preferences
        tone = await self.preferences.get("tone") or "professional"
        format_pref = await self.preferences.get("format") or "concise"
        expertise = await self.preferences.get("expertise_level") or "intermediate"

        # Check knowledge base for relevant info
        relevant = await self.knowledge.search(request, limit=3)

        # Build personalized response
        response = {
            "answer": f"Based on your preferences (tone={tone}, format={format_pref}): {request}",
            "personalization": {
                "tone": tone,
                "format": format_pref,
                "expertise_level": expertise,
            },
            "context_used": len(relevant),
            "knowledge_entries": [r.get("key", "") for r in relevant],
        }

        # Store this interaction for future context
        run_count = await self.preferences.get("run_count") or 0
        await self.preferences.set("run_count", run_count + 1)

        # If we don't know the user's preferred tone yet, ask
        if run_count == 0:
            pref = await self.learn_preference(
                "What communication style do you prefer?",
                ["formal", "professional", "casual", "technical"],
            )
            if isinstance(pref, dict) and "value" in pref:
                await self.preferences.set("tone", pref["value"])
                response["personalization"]["tone"] = pref["value"]

        return response
