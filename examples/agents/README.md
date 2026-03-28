# Temir Agent Examples

Open-source primitive agents that demonstrate the Temir SDK and seed the marketplace. These agents are designed to be **composed** — an orchestrator agent can delegate to any of these via the Agent Protocol.

## Quick Start

```bash
pip install temir-sdk
cd examples/agents
temir test --module text_processor
```

## First Helper Starter Template

Use this when you want a single helper that already demonstrates all 3 evolution layers:

- Layer 1: interaction streams (`@interaction`)
- Layer 2: delegation (`@delegate`)
- Layer 3: scoped memory (`memory()`)

```bash
cd examples/agents
temir test --module first_helper_template --agent first-helper-starter \
  --inputs @first_helper_inputs.json
```

Then deploy:

```bash
temir deploy --module first_helper_template
```

## Catalog

### Foundation Agents (Stateless Primitives)

| Agent | File | Description | Surfaces |
|---|---|---|---|
| `text-summarizer` | `text_processor.py` | Summarize text using LLM | api, slack, hosted |
| `sentiment-analyzer` | `text_processor.py` | Analyze sentiment of text | api, slack |
| `language-detector` | `text_processor.py` | Detect language of text | api |
| `pdf-extractor` | `document_agents.py` | Extract text and structure from PDFs | api, hosted |
| `csv-analyzer` | `document_agents.py` | Analyze CSV data, generate insights | api, hosted |

### Interactive Agents (Human-in-the-Loop)

| Agent | File | Description | Key Interactions |
|---|---|---|---|
| `data-classifier` | `interactive_agents.py` | Classify data with human confirmation | confirm_classification |
| `content-reviewer` | `interactive_agents.py` | Review and approve content | approve_content, request_edits |
| `invoice-processor` | `financial_agents.py` | Extract and process invoices | confirm_vendor, confirm_line_items |

### Composable Agents (Orchestrators)

| Agent | File | Description | Delegates To |
|---|---|---|---|
| `report-generator` | `orchestrator_agents.py` | Generate reports from multiple sources | text-summarizer, csv-analyzer |
| `content-pipeline` | `orchestrator_agents.py` | Content creation with review | text-summarizer, content-reviewer, sentiment-analyzer |

### Memory-Enabled Agents (Adaptive)

| Agent | File | Description | Memory Scopes |
|---|---|---|---|
| `smart-classifier` | `adaptive_agents.py` | Classifier that learns from corrections | tenant: learned-mappings |
| `personalized-assistant` | `adaptive_agents.py` | Assistant that remembers preferences | user: preferences, tenant: knowledge |

## Architecture

```
Orchestrator Agent (report-generator)
├── @delegate → text-summarizer
├── @delegate → csv-analyzer
├── @interaction → confirm_structure (human approval)
└── @memory → report-templates (tenant-scoped)
```

Every delegation produces a receipt. Every interaction is auditable. Every memory write is scoped and bounded.

## License

Apache 2.0
