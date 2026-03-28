Status: Active
Owner: Product / Architecture
Created: March 2026
Last Updated: March 2026

# Temir AI Vision — One to Rule Them All

## The Idea

There is one AI at the top: **Temir AI**. Like the One Ring in Tolkien — "one to rule them all" — it is the single point of contact between a user and the entire universe of AI models, tools, and helpers.

The user talks to Temir. Temir handles everything else.

---

## 1) The Problem We're Solving

The AI landscape is fracturing. Hugging Face hosts 500,000+ models. OpenAI, Anthropic, Google, Stability, Midjourney, RunwayML, ElevenLabs, and hundreds of others each offer specialized capabilities. Some take text, some images, some video. Some are interactive. Some are real-time. Some produce structured data, some produce visual art, some produce 3D models.

No human can navigate this. The current state is:

- **Discovery is manual.** Users must find, evaluate, and learn each tool individually.
- **Interaction is fragmented.** Each model has its own API, its own auth, its own input/output format.
- **Cost is opaque.** Users have no idea what they're spending across tools until the invoice arrives.
- **Composition is impossible.** Chaining a text model → image model → video model requires custom glue code.
- **Trust is absent.** No audit trail, no signed receipts, no verifiable record of what AI did.

Temir AI solves all five.

## 2) The Vision

### The User's Experience

```
User: "I need a technical drawing of a cargo ship with detailed cross-sections,
       annotated with load calculations for a 50,000 DWT vessel."

Temir AI:
  │
  ├─ THINK: This requires naval architecture knowledge, technical drawing,
  │         and engineering calculations. Let me find the right tools.
  │
  ├─ DISCOVER: Found 3 relevant models:
  │   • ship-structural-analyzer (engineering calculations)
  │   • technical-drawing-ai (CAD-quality technical illustrations)
  │   • annotation-engine (engineering annotation overlay)
  │
  ├─ PLAN: "Here's my approach:
  │   1. Calculate structural loads for 50,000 DWT ($0.30)
  │   2. Generate cross-section drawings ($1.20)
  │   3. Overlay annotations with calculations ($0.45)
  │   Total estimated: $1.95. Proceed?"
  │
  ├─ User: "Go ahead"
  │
  ├─ DIRECT (real-time):
  │   ├── Ship analyzer running... [$0.12 so far]
  │   │   Live: "Calculating hull stress at frame 42..."
  │   │
  │   ├── Technical drawing generating... [$0.55 so far]
  │   │   Live: [cross-section rendering appearing in real-time]
  │   │   User: "Make the waterline more visible"
  │   │   Temir: [adjusts parameters, drawing updates live]
  │   │
  │   └── Annotations overlaying... [$0.30 so far]
  │       Live: [annotations appearing on the drawing]
  │
  ├─ DELIVER:
  │   "Here are your technical drawings with structural analysis."
  │   [Interactive viewer: pan, zoom, toggle layers]
  │   [Download: SVG, PDF, DXF]
  │
  └─ RECEIPT:
      Total: $1.87
      ├── ship-structural-analyzer: $0.28 (builder: NavalTech)
      ├── technical-drawing-ai: $1.14 (builder: CADWorks)
      ├── annotation-engine: $0.35 (builder: AnnotateIO)
      └── temir-ai orchestration: $0.10 (platform)
      Signed: EdDSA ✓ | Receipt ID: rcpt_8f2a...
```

### What Makes This Different

1. **Temir is the director, not the performer.** It doesn't generate drawings — it finds, coordinates, and directs the AI that does.
2. **Real-time orchestration.** The user sees progress, costs, and intermediate results as they happen — not after.
3. **Interactive during execution.** The user can steer, adjust, and redirect while models are running.
4. **Every atom has a receipt.** Every model invocation, every tool call, every second of compute produces a signed, verifiable receipt.
5. **Builders get paid automatically.** The technical-drawing-ai builder gets their $1.14 without negotiation.

## 3) Model Universe — What Temir Can Orchestrate

Temir doesn't care what kind of AI it's working with. The platform defines a **universal adapter layer** that normalizes interaction with any model type:

### Model Taxonomy

| Category | Input | Output | Examples | Interaction Mode |
| --- | --- | --- | --- | --- |
| **Text → Text** | Text | Text | GPT-4, Claude, Gemini, DeepSeek | Request/Response, Streaming |
| **Text → Image** | Text, params | Image(s) | DALL-E, Stable Diffusion, Midjourney | Request/Response, Progressive |
| **Text → Video** | Text, params | Video | Runway, Pika, Sora | Async, Progressive |
| **Text → Audio** | Text | Audio | ElevenLabs, Bark, XTTS | Streaming |
| **Text → 3D** | Text, params | 3D model | Meshy, Shap-E, TripoSR | Async |
| **Text → Code** | Text | Code, execution | Codex, Claude, DeepSeek Coder | Streaming, Interactive |
| **Image → Text** | Image | Text | GPT-4V, LLaVA, Moondream | Request/Response |
| **Image → Image** | Image, params | Image | ControlNet, IP-Adapter, SDXL | Request/Response |
| **Audio → Text** | Audio | Text | Whisper, AssemblyAI | Streaming, Batch |
| **Video → Text** | Video | Text | Gemini Pro Vision, GPT-4V | Batch |
| **Multimodal** | Any | Any | Gemini, GPT-4o | Streaming, Interactive |
| **Interactive** | Bidirectional | Bidirectional | Real-time agents, simulations | WebSocket, Real-time |
| **Structured** | Schema | Schema | Data extractors, classifiers | Request/Response |
| **Generative** | Params | Media | Music gen, texture gen, map gen | Async, Progressive |

### Beyond Today's Models

The taxonomy is deliberately open-ended. We don't know what AI models will exist in 2 years. The adapter layer is designed so that **any new model type can be added without changing the core protocol**. Whether it's:

- A real-time collaborative AI that multiple users interact with simultaneously
- A physical-world AI that controls robotics or IoT devices
- A simulation AI that runs complex scenarios
- A specialized domain AI (medical imaging, legal analysis, financial modeling)

Temir's job stays the same: discover, direct, deliver, receipt.

## 4) Director Mode — The New Interaction Paradigm

Traditional AI orchestration is **sequential**: request → wait → response. Temir introduces **Director Mode** — a real-time orchestration paradigm where Temir AI actively manages a live session:

### How Director Mode Works

```
┌──────────────────────────────────────────────────────────────────────────┐
│                        DIRECTOR MODE                                     │
├──────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  Temir AI (Director)                                                     │
│     │                                                                    │
│     ├── Opens session with user                                          │
│     │                                                                    │
│     ├── Discovers and provisions models                                  │
│     │   ├── Model A: text-to-image (warm, ready)                        │
│     │   ├── Model B: image annotator (warm, ready)                      │
│     │   └── Model C: structural analyzer (computing...)                 │
│     │                                                                    │
│     ├── Streams intermediate results to user                            │
│     │   ├── User sees Model C progress bar                              │
│     │   ├── User sees Model A generating image in real-time             │
│     │   └── User can interact: "zoom in on section 3"                   │
│     │                                                                    │
│     ├── Reacts to user feedback in real-time                            │
│     │   ├── Adjusts Model A parameters based on feedback                │
│     │   ├── Redirects Model B to focus on user-selected area            │
│     │   └── Spawns Model D if user request evolves                      │
│     │                                                                    │
│     ├── Manages cost in real-time                                        │
│     │   ├── Running total: $1.23 and counting                           │
│     │   ├── "This next step will cost ~$0.50. Continue?"                │
│     │   └── Budget guardrails enforced per model                        │
│     │                                                                    │
│     └── Delivers final composite result                                  │
│         ├── Assembled from all model outputs                             │
│         ├── Rendered in appropriate format (interactive, static, etc.)   │
│         └── Full receipt chain signed and available                      │
│                                                                          │
└──────────────────────────────────────────────────────────────────────────┘
```

### Director Mode vs. Traditional Orchestration

| Aspect | Traditional | Director Mode |
| --- | --- | --- |
| **Flow** | Sequential: A → B → C → done | Concurrent: A,B,C running, user steering |
| **User involvement** | Before (inputs) and after (outputs) | Continuous — user is in the loop |
| **Intermediate results** | Hidden until completion | Streamed in real-time |
| **Cost visibility** | After the fact | Live counter with projections |
| **Adaptability** | Fixed plan | Dynamic — models added/removed/redirected |
| **Rendering** | Static output | Adaptive — interactive, animated, layered |

### Communication Channels

Director Mode requires richer communication than HTTP request/response:

| Channel | Purpose | Protocol |
| --- | --- | --- |
| **Command Channel** | Temir → Model: instructions, parameters | HTTP, gRPC, WebSocket |
| **Progress Channel** | Model → Temir: status, intermediate results | SSE, WebSocket, Polling |
| **User Channel** | Temir ↔ User: interaction, steering | WebSocket (primary), SSE (fallback) |
| **Receipt Channel** | Model → Temir → User: cost events | WebSocket (embedded in User Channel) |
| **Render Channel** | Temir → User: assembled visual output | WebSocket + Binary frames |

## 5) The Render Engine — Automatic Output Presentation

Whatever the AI produces, Temir presents it to the user automatically. The **Render Engine** is the output layer that adapts to content type:

### Render Modes

| Mode | When Used | Example |
| --- | --- | --- |
| **Static** | Final, non-interactive outputs | PDF report, generated image, audio file |
| **Streaming** | Text or data generated progressively | LLM response, real-time transcription |
| **Progressive** | Visual content building up over time | Image generation, video rendering |
| **Interactive** | User can manipulate the output | 3D model viewer, interactive chart, annotatable image |
| **Reactive** | Output changes based on input changes | Live data dashboard, parameter tweaker |
| **Composite** | Multiple outputs assembled together | Drawing + annotations + calculations in one view |
| **Immersive** | Full-screen, potentially 3D/AR | 3D architectural walkthrough, simulation viewer |

### Render Pipeline

```
Model Output → Type Detection → Adapter → Layout Engine → Surface Renderer
                                                              │
                                                              ├── Console (Web): Full interactive rendering
                                                              ├── Slack: Compressed cards + links to full view
                                                              ├── API: Raw data + render hints
                                                              ├── Embed: Sandboxed interactive rendering
                                                              └── Mobile (future): Adaptive touch rendering
```

The Render Engine doesn't require models to know about rendering. Models produce raw output (images, data, text). Temir determines the best presentation and assembles it for the user's surface.

## 6) Live Receipt Stream — Trust in Real-Time

Receipts are not post-hoc paperwork. In Temir, receipts are **live**:

```
┌─────────────────────────────────────────────────────────────────┐
│  Live Receipt Stream                              Total: $1.87  │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  12:00:01  temir-ai orchestration started           +$0.00      │
│  12:00:02  ► ship-structural-analyzer invoked                    │
│  12:00:05    ├── computing hull stress...           +$0.12      │
│  12:00:08    └── completed                          +$0.28  ✓  │
│  12:00:09  ► technical-drawing-ai invoked                        │
│  12:00:12    ├── generating cross-section 1/3...    +$0.38      │
│  12:00:18    ├── generating cross-section 2/3...    +$0.76      │
│  12:00:22    ├── user adjustment applied            +$0.00      │
│  12:00:25    └── completed                          +$1.14  ✓  │
│  12:00:26  ► annotation-engine invoked                           │
│  12:00:30    └── completed                          +$0.35  ✓  │
│  12:00:31  temir-ai orchestration completed         +$0.10      │
│                                                                  │
│  ─────────────────────────────────────────────────────────────   │
│  Receipt: rcpt_8f2a...  │  Signature: EdDSA ✓  │  Verify →     │
│  Breakdown: [NavalTech $0.28] [CADWorks $1.14] [AnnotateIO $0.35] │
└─────────────────────────────────────────────────────────────────┘
```

The live receipt stream serves three purposes:

1. **Trust**: Users see exactly where their money goes, in real-time.
2. **Control**: Users can stop execution if costs exceed expectations.
3. **Monetization**: Builders see their earnings accumulate with every invocation.

## 7) New Communication Methods

Some AI models don't fit the HTTP request/response paradigm. Temir introduces **adapter protocols** for diverse model interaction patterns:

### Protocol Catalog

| Protocol | Use Case | Transport |
| --- | --- | --- |
| **Request/Response** | Standard API calls | HTTP/HTTPS |
| **Streaming** | Progressive text/data generation | SSE, WebSocket |
| **Bidirectional** | Interactive, real-time models | WebSocket, gRPC bidirectional |
| **Async Job** | Long-running tasks (video gen, training) | HTTP + Webhook callback |
| **Progressive Render** | Visual content that builds up | WebSocket + binary frames |
| **Pub/Sub** | Event-driven models | Redis, NATS, MQTT |
| **RPC** | Low-latency model serving | gRPC, Thrift |
| **File Exchange** | Large input/output (datasets, media) | S3 presigned URLs |

### Adapter Interface

Every model adapter implements a universal interface regardless of the underlying protocol:

```
┌──────────────────────────────────────────────────────────────────┐
│  Universal Model Adapter Interface                                │
├──────────────────────────────────────────────────────────────────┤
│                                                                    │
│  invoke(input, options) → AsyncIterator<AdapterEvent>             │
│                                                                    │
│  AdapterEvent:                                                     │
│    | { type: "started", metadata }                                │
│    | { type: "progress", percent, preview? }                      │
│    | { type: "chunk", data, content_type }                        │
│    | { type: "interaction_needed", request }                      │
│    | { type: "cost_tick", cumulative_minor, delta_minor }         │
│    | { type: "completed", output, receipt_data }                  │
│    | { type: "failed", error, partial_output? }                   │
│                                                                    │
│  send_interaction(response) → void                                │
│  cancel() → void                                                   │
│  get_capabilities() → ModelCapabilities                           │
│                                                                    │
└──────────────────────────────────────────────────────────────────┘
```

This means Temir AI doesn't need to know whether a model uses HTTP or WebSocket or gRPC. It calls `invoke()` and reacts to the event stream. The adapter handles the protocol translation.

## 8) The Flywheel — Expanded

The original flywheel was:
```
More helpers → Temir AI more capable → more users → more revenue for builders → more helpers
```

The expanded flywheel adds model diversity:
```
                    ┌──────────────────────────────────┐
                    │                                    │
          ┌────────▼─────────┐                          │
          │  More AI Models   │                          │
          │  on Platform      │                          │
          └────────┬─────────┘                          │
                   │                                     │
          ┌────────▼─────────┐                          │
          │  Temir AI         │                          │
          │  More Capable     │                          │
          └────────┬─────────┘                          │
                   │                                     │
          ┌────────▼─────────┐                          │
          │  More Users       │                          │
          │  More Use Cases   │                          │
          └────────┬─────────┘                          │
                   │                                     │
          ┌────────▼─────────┐     ┌──────────────┐     │
          │  More Revenue     │────►│ Trust Layer   │────┘
          │  for Builders     │     │ (receipts,    │
          └──────────────────┘     │  monetization)│
                                    └──────────────┘
```

The trust layer (receipts + monetization) is the engine that makes the flywheel spin. Without it, model builders have no reason to join. With it, every invocation generates revenue and trust.

## 9) Sequencing Strategy — How We Get There

### Phase 1: Trust + Monetization Foundation (Current — H1 2026)

**What exists:** Signed receipts, double-entry ledger, Stripe Connect, multi-surface distribution.

**What we're building:** Receipt verification, refunds, Console Runner reliability, Interaction Streams (Layer 1), Agent Protocol (Layer 2) foundations.

**Why first:** This is the 10x differentiator. No other platform has verifiable receipts + automatic creator payments.

### Phase 2: Universal Model Adapters (H2 2026)

**Goal:** Temir can interact with any AI model, not just text-based helpers.

| Milestone | Description |
| --- | --- |
| Adapter protocol specification | Universal interface for all model types |
| HTTP adapter | Standard REST API models (most Hugging Face, OpenAI, etc.) |
| Streaming adapter | SSE/WebSocket models (LLMs, real-time generators) |
| Async job adapter | Long-running models (video generation, training) |
| Hugging Face connector | Direct integration with HF Inference API |
| Model type registry | Catalog supports model type metadata |

### Phase 3: Director Mode (H1 2027)

**Goal:** Temir AI can orchestrate real-time, interactive, multi-model sessions.

| Milestone | Description |
| --- | --- |
| Director Mode protocol | Bidirectional session management |
| Live receipt stream | Real-time cost events during orchestration |
| Progressive render | Visual outputs build up during generation |
| Interactive steering | User can redirect models mid-execution |
| Multi-model composition | Multiple models producing composite output |

### Phase 4: Render Engine (H1 2027, parallel with Phase 3)

**Goal:** Any output type is automatically presented to users in the best format.

| Milestone | Description |
| --- | --- |
| Type detection | Automatic content type identification |
| Surface-adaptive rendering | Same output rendered differently per surface |
| Interactive viewers | Pan/zoom/rotate for images, 3D, charts |
| Composite layouts | Multiple outputs assembled into one view |
| Download/export | PDF, SVG, CSV, etc. for any output |

### Phase 5: Open Model Marketplace (H2 2027)

**Goal:** Anyone can publish any AI model on Temir and earn from it.

| Milestone | Description |
| --- | --- |
| Model publishing flow | Register, test, publish any model |
| Quality scoring | Automated quality and reliability scoring |
| Pricing flexibility | Per-token, per-image, per-second, per-request |
| Model versioning | Semantic versioning with rollback |
| Builder analytics | Detailed usage, revenue, and feedback dashboards |

## 10) What This Means for the Existing Architecture

The good news: the existing architecture supports this vision with extensions, not rewrites.

| Existing Component | Extension Needed |
| --- | --- |
| **Manifest schema** | Add `model_type`, `adapter_protocol`, `output_types`, `capabilities` |
| **Run orchestrator** | Add Director Mode (concurrent model sessions, real-time events) |
| **Receipt system** | Add live cost events (cost_tick), multi-model receipt chains |
| **Event bus (SSE/Redis)** | Upgrade to WebSocket for bidirectional + binary frames |
| **Render layer (web)** | Add adaptive renderers per output type |
| **Catalog API** | Add model type filtering, capability search |
| **Agent Protocol (Layer 2)** | Already designed for multi-agent delegation — extends naturally |
| **Interaction Streams (Layer 1)** | Already designed for mid-run interaction — extends to Director Mode |
| **Temporal workflows** | Supports concurrent child workflows — fits fan-out pattern |

## 11) Competitive Positioning

| Competitor | What They Do | What They Miss |
| --- | --- | --- |
| OpenAI | Build models | No marketplace, no receipts, no builder payments |
| Hugging Face | Host models | No orchestration, no trust layer, no monetization |
| LangChain | Framework for chaining | No billing, no receipts, no marketplace, dev-only |
| Zapier AI | Simple AI automations | No real-time, no multi-model, no trust |
| Replicate | Run models via API | No orchestration, no marketplace economics |

**Temir's wedge:** The only platform where AI orchestration produces signed receipts, and every creator gets paid automatically. The trust + monetization layer is the moat.

## Related Documents

- [Temir AI — Orchestrator Agent](./temir-ai.md)
- [Agent Interaction Protocol](./agent-interaction-protocol.md)
- [Universal Model Adapter Protocol](./universal-model-adapter.md)
- [Render Engine](./render-engine.md)
- [Live Receipt Stream](./live-receipt-stream.md)
- [Product Principles](./product-principles.md)

## Changelog

- March 2026: Vision document created. Maps "one to rule them all" concept to platform architecture.
