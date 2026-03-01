"""
Text processing agents — stateless primitives for text analysis.

These are the building blocks that orchestrator agents compose.

Usage:
    temir test --module text_processor --agent text-summarizer \
        --inputs '{"text": "Long article about AI agents..."}'
"""

from temir import Agent, Pricing


@Agent(
    name="text-summarizer",
    description="Summarize text into a concise overview. Supports configurable length and style.",
    version="1.0.0",
    pricing={"model": "per_run", "amount_minor": 25},
    surfaces=["api", "slack", "hosted"],
    categories=["text", "ai", "summarization"],
)
class TextSummarizer:
    """Condense long text into clear, concise summaries."""

    async def run(
        self,
        text: str,
        max_length: int = 200,
        style: str = "professional",
    ) -> dict:
        # In production, this would call an LLM (OpenAI, Anthropic, etc.)
        # via the manifest's webhook or container execution.
        words = text.split()
        target_words = min(len(words), max_length // 5)
        summary = " ".join(words[:target_words]) + "..."

        return {
            "summary": summary,
            "original_length": len(text),
            "summary_length": len(summary),
            "compression_ratio": round(len(summary) / max(len(text), 1), 2),
            "style": style,
        }


@Agent(
    name="sentiment-analyzer",
    description="Analyze the sentiment of text. Returns polarity, confidence, and key phrases.",
    version="1.0.0",
    pricing={"model": "per_run", "amount_minor": 15},
    surfaces=["api", "slack"],
    categories=["text", "ai", "analysis"],
)
class SentimentAnalyzer:
    """Determine the emotional tone of text."""

    async def run(self, text: str) -> dict:
        # Simplified sentiment logic for demonstration.
        # Production version would use an NLP model.
        positive_words = {"good", "great", "excellent", "amazing", "love", "happy", "wonderful", "best"}
        negative_words = {"bad", "terrible", "awful", "hate", "worst", "poor", "horrible", "disappointing"}

        words_lower = set(text.lower().split())
        pos_count = len(words_lower & positive_words)
        neg_count = len(words_lower & negative_words)
        total = pos_count + neg_count

        if total == 0:
            polarity = "neutral"
            score = 0.0
        elif pos_count > neg_count:
            polarity = "positive"
            score = pos_count / total
        else:
            polarity = "negative"
            score = -(neg_count / total)

        return {
            "polarity": polarity,
            "score": round(score, 2),
            "confidence": round(min(total / 5, 1.0), 2),
            "word_count": len(text.split()),
        }


@Agent(
    name="language-detector",
    description="Detect the language of input text with confidence scores.",
    version="1.0.0",
    pricing={"model": "per_run", "amount_minor": 10},
    surfaces=["api"],
    categories=["text", "i18n"],
)
class LanguageDetector:
    """Identify the language of text."""

    async def run(self, text: str) -> dict:
        # Simplified language detection for demonstration.
        common_en = {"the", "is", "and", "of", "to", "in", "it", "that"}
        common_es = {"el", "la", "de", "en", "es", "un", "que", "los"}
        common_fr = {"le", "la", "de", "et", "les", "des", "en", "un"}
        common_de = {"der", "die", "und", "ist", "den", "ein", "das", "auf"}

        words = set(text.lower().split())
        scores = {
            "en": len(words & common_en),
            "es": len(words & common_es),
            "fr": len(words & common_fr),
            "de": len(words & common_de),
        }

        detected = max(scores, key=scores.get)  # type: ignore[arg-type]
        total = sum(scores.values())
        confidence = scores[detected] / max(total, 1)

        return {
            "language": detected,
            "confidence": round(confidence, 2),
            "scores": {k: round(v / max(total, 1), 2) for k, v in scores.items()},
        }
