Status: Active
Owner: Platform / Architecture
Created: March 2026
Last Updated: March 2026

# Render Engine — Adaptive Output Presentation

The Render Engine is the output layer that automatically presents AI-generated content to users in the most appropriate format for their surface. It bridges the gap between raw model output and human-consumable experience.

---

## 1) The Problem

AI models produce diverse outputs — text, images, audio, video, 3D models, structured data, interactive content. Today, most AI platforms dump raw output to the user and call it done. This fails because:

- A generated image shown as a base64 string is useless.
- A 3D model delivered as a GLTF file needs a viewer, not a download link.
- An interactive visualization needs a runtime, not a static screenshot.
- The same output needs different presentation on web vs. Slack vs. API vs. mobile.

The Render Engine makes output presentation automatic, surface-adaptive, and composable.

## 2) Design Principles

1. **Content-driven.** The render mode is determined by the content, not declared by the model. Models produce raw output; the engine decides how to present it.
2. **Surface-adaptive.** The same output renders differently on Console (full interactive), Slack (compact card + link), API (raw data + render hints), and Embed (sandboxed interactive).
3. **Progressive.** Rendering starts before the model finishes. Partial results are shown as they arrive.
4. **Composable.** Multiple outputs from multiple models can be assembled into a single composite view.
5. **Downloadable.** Users can always export to standard formats (PDF, PNG, SVG, CSV, etc.) regardless of render mode.

## 3) Render Modes

### Static Render

Final, non-interactive outputs displayed as-is.

| Content Type | Renderer | Example |
| --- | --- | --- |
| `text/plain` | Text block with copy button | LLM response, summary |
| `text/markdown` | Markdown renderer | Formatted report |
| `image/png`, `image/webp` | Image viewer (zoom, pan) | Generated image, chart |
| `image/svg+xml` | SVG renderer (scalable) | Diagram, technical drawing |
| `audio/wav`, `audio/mp3` | Audio player | Generated speech, music |
| `video/mp4`, `video/webm` | Video player | Generated video |
| `application/pdf` | PDF viewer | Generated document |
| `application/json` | JSON tree viewer | Structured data output |

### Streaming Render

Content that arrives progressively and renders as it comes.

```
┌──────────────────────────────────────────────────────────────────┐
│  Streaming Text Render                                            │
├──────────────────────────────────────────────────────────────────┤
│                                                                    │
│  "The cargo ship design features a double-hull structure with     │
│   reinforced bulkheads at frames 20, 40, and 60. The maximum     │
│   deadweight tonnage is calculated at 52,340 DWT based on the    │
│   following parameters..."                                        │
│                                                                    │
│   █ (cursor — more content arriving)                              │
│                                                                    │
└──────────────────────────────────────────────────────────────────┘
```

**Supported types:** Text (token-by-token), JSON (field-by-field), Markdown (block-by-block).

### Progressive Render

Visual content that builds up over time, showing the generation process.

```
┌──────────────────────────────────────────────────────────────────┐
│  Progressive Image Render                          67% complete   │
├──────────────────────────────────────────────────────────────────┤
│                                                                    │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │                                                            │    │
│  │         [Image building up — low res → high res]          │    │
│  │                                                            │    │
│  │    Current: 512x512 → Target: 2048x2048                   │    │
│  │                                                            │    │
│  └──────────────────────────────────────────────────────────┘    │
│                                                                    │
│  ████████████████████░░░░░░░░░░  67%                              │
│                                                                    │
│  Cost so far: $0.38                         [Cancel] [Adjust]     │
│                                                                    │
└──────────────────────────────────────────────────────────────────┘
```

**Supported types:** Images (low-res → high-res), video (frame previews), 3D (wireframe → textured).

### Interactive Render

Output the user can manipulate directly.

| Content Type | Interaction | Example |
| --- | --- | --- |
| Image | Pan, zoom, measure, annotate | Technical drawing viewer |
| 3D Model (`model/gltf+json`) | Rotate, zoom, explode view, cross-section | 3D ship model |
| Chart (`application/vnd.temir.chart`) | Hover details, zoom axis, filter series | Data visualization |
| Map (`application/vnd.temir.map`) | Pan, zoom, layer toggle, query features | Geographic analysis |
| Code | Syntax highlight, run, edit, diff | Code generation |
| Table | Sort, filter, paginate, export | Structured data output |

### Reactive Render

Output that changes based on user input parameters in real-time.

```
┌──────────────────────────────────────────────────────────────────┐
│  Reactive Render — Parameter Tweaker                              │
├──────────────────────────────────────────────────────────────────┤
│                                                                    │
│  Parameters:                        Output:                       │
│  ┌─────────────────────────┐       ┌──────────────────────────┐  │
│  │ Hull width:  ◄━━━●━━━► │       │                          │  │
│  │              28m        │       │  [Live-updating          │  │
│  │                         │       │   cross-section          │  │
│  │ Draft:       ◄━━●━━━━► │       │   drawing based on       │  │
│  │              12m        │       │   parameter changes]     │  │
│  │                         │       │                          │  │
│  │ DWT:         ◄━━━━●━━► │       │  Load: 48,200 DWT       │  │
│  │              50000      │       │  Stress: 142 MPa  ✓     │  │
│  └─────────────────────────┘       └──────────────────────────┘  │
│                                                                    │
│  Each parameter change re-invokes model ($0.05/adjustment)        │
│  Adjustments made: 3 │ Additional cost: $0.15                     │
│                                                                    │
└──────────────────────────────────────────────────────────────────┘
```

### Composite Render

Multiple outputs from multiple models assembled into a single view.

```
┌──────────────────────────────────────────────────────────────────┐
│  Composite Render — Ship Design Report                            │
├──────────────────────────────────────────────────────────────────┤
│                                                                    │
│  ┌──────────────────────────────────────────────────────┐        │
│  │              [Interactive 3D model viewer]             │        │
│  │              Source: technical-drawing-ai              │        │
│  └──────────────────────────────────────────────────────┘        │
│                                                                    │
│  ┌─────────────────────┐    ┌────────────────────────────┐       │
│  │  Structural Analysis │    │  Load Calculations          │       │
│  │  Source: ship-analyzer│    │  Source: structural-calc    │       │
│  │                      │    │                             │       │
│  │  Max stress: 156 MPa │    │  DWT: 50,000 t             │       │
│  │  Safety factor: 2.1  │    │  Displacement: 62,400 t    │       │
│  │  Classification: A1  │    │  GM: 1.84 m                │       │
│  └─────────────────────┘    └────────────────────────────┘       │
│                                                                    │
│  ┌──────────────────────────────────────────────────────┐        │
│  │  Summary (generated by Temir AI)                      │        │
│  │  "The vessel meets all classification requirements..." │        │
│  └──────────────────────────────────────────────────────┘        │
│                                                                    │
│  [Download PDF]  [Download CAD]  [Share]  [View Receipt Chain]    │
│                                                                    │
└──────────────────────────────────────────────────────────────────┘
```

## 4) Render Pipeline

```
                          ┌─────────────────────┐
                          │  Model Output(s)     │
                          └─────────┬───────────┘
                                    │
                          ┌─────────▼───────────┐
                          │  Type Detector       │
                          │  Detect content type │
                          │  from MIME / magic   │
                          └─────────┬───────────┘
                                    │
                          ┌─────────▼───────────┐
                          │  Render Resolver     │
                          │  Pick render mode    │
                          │  based on:           │
                          │  - Content type      │
                          │  - Model capabilities│
                          │  - Target surface    │
                          │  - User preferences  │
                          └─────────┬───────────┘
                                    │
                   ┌────────────────┼────────────────┐
                   │                │                  │
          ┌────────▼──────┐  ┌─────▼──────┐  ┌──────▼────────┐
          │  Single Output│  │  Multi-Out  │  │  Composite    │
          │  Renderer     │  │  Renderer   │  │  Assembler    │
          └────────┬──────┘  └─────┬──────┘  └──────┬────────┘
                   │               │                  │
                   └───────────────┼──────────────────┘
                                   │
                          ┌────────▼────────┐
                          │  Surface Router  │
                          └────────┬────────┘
                                   │
              ┌────────────┬───────┼────────┬──────────┐
              │            │       │        │          │
        ┌─────▼────┐ ┌────▼──┐ ┌──▼───┐ ┌──▼───┐ ┌───▼──┐
        │ Console  │ │ Slack │ │ API  │ │Embed │ │Mobile│
        │ (full)   │ │(card) │ │(raw) │ │(sand)│ │(adpt)│
        └──────────┘ └───────┘ └──────┘ └──────┘ └──────┘
```

### Type Detector

Automatically identifies content type using:
1. Explicit MIME type from the adapter
2. File magic bytes for binary content
3. Content analysis for ambiguous types (JSON that looks like a chart spec, etc.)

### Render Resolver

Selects the appropriate render mode by considering:

| Factor | Example |
| --- | --- |
| Content type | `image/png` → static image viewer |
| Streaming flag | Streaming text → streaming render |
| Multiple outputs | 3 images + text → composite render |
| Model capabilities | Interactive model → interactive render |
| Surface constraints | Slack → compressed card, API → raw data |
| User preferences | "Always show raw JSON" → JSON tree |

### Surface Router

Adapts the render to each surface's capabilities:

| Surface | Capabilities | Fallback Strategy |
| --- | --- | --- |
| **Console** | Full interactive rendering, WebGL, video playback | n/a (richest surface) |
| **Slack** | Images, text, cards (Block Kit), buttons | Link to full Console view for interactive content |
| **API** | Raw data, render hints in metadata | Caller renders based on hints |
| **Embed** | Sandboxed interactive rendering, limited APIs | Subset of Console capabilities |
| **Mobile** | Touch-optimized rendering, limited screen | Responsive layouts, gesture controls |

## 5) Render Components

### Client-Side Architecture (Console)

```typescript
interface RenderComponent {
  contentType: ContentType;
  renderMode: RenderMode;
  canRender(output: AdapterOutput): boolean;
  render(output: AdapterOutput, options: RenderOptions): React.ReactNode;
}

type RenderMode =
  | 'static'
  | 'streaming'
  | 'progressive'
  | 'interactive'
  | 'reactive'
  | 'composite';

interface RenderOptions {
  surface: Surface;
  maxWidth?: number;
  maxHeight?: number;
  theme: 'light' | 'dark';
  allowDownload: boolean;
  allowFullscreen: boolean;
  showCostOverlay: boolean;
  interactionEnabled: boolean;
}
```

### Renderer Registry

```typescript
const rendererRegistry = new Map<string, RenderComponent>([
  ['text/plain', TextRenderer],
  ['text/markdown', MarkdownRenderer],
  ['text/html', HtmlSandboxRenderer],
  ['image/png', ImageRenderer],
  ['image/svg+xml', SvgRenderer],
  ['audio/*', AudioPlayerRenderer],
  ['video/*', VideoPlayerRenderer],
  ['model/gltf+json', ThreeDRenderer],
  ['application/json', JsonTreeRenderer],
  ['application/vnd.temir.chart', ChartRenderer],
  ['application/vnd.temir.interactive', InteractiveRenderer],
  ['application/vnd.temir.composite', CompositeRenderer],
]);
```

### Composite Layout Engine

When multiple outputs need to be assembled:

```typescript
interface CompositeLayout {
  type: 'grid' | 'stack' | 'sidebar' | 'tabbed' | 'layered';
  sections: LayoutSection[];
}

interface LayoutSection {
  id: string;
  outputRef: string;         // Reference to specific model output
  position: GridPosition;    // Row, col, span
  renderOverrides?: Partial<RenderOptions>;
}
```

The layout is auto-generated by Temir AI based on output types, or can be explicitly specified by the director model.

## 6) Streaming Render Protocol

For progressive and streaming renders, the engine maintains a render state that updates with each event:

```typescript
interface RenderState {
  mode: RenderMode;
  status: 'initializing' | 'streaming' | 'complete' | 'error';
  outputs: Map<string, PartialOutput>;
  costState: LiveCostState;
  interactions: ActiveInteraction[];
}

interface PartialOutput {
  contentType: ContentType;
  chunks: AdapterChunk[];
  assembled?: AdapterOutput;  // Assembled when enough chunks arrive
  progress: number;           // 0-100
}
```

### Client-Side Update Flow

```
WebSocket event: { type: "chunk", data: "...", contentType: "text/markdown" }
    │
    ▼
RenderState.outputs.get("text-output").chunks.push(chunk)
    │
    ▼
Renderer re-renders with new chunk
    │
    ▼
User sees new text appear (streaming effect)
```

```
WebSocket event: { type: "progress", percent: 45, preview: { kind: "url", url: "..." } }
    │
    ▼
RenderState.outputs.get("image-output").progress = 45
    │
    ▼
Renderer shows low-res preview at 45% progress
```

## 7) Surface-Specific Rendering

### Console (Web)

Full-featured rendering with all interactive capabilities:

- WebGL for 3D content (Three.js)
- Canvas for charts and visualizations (D3, Chart.js)
- Inline audio/video players
- Pan/zoom image viewers
- Code editors with syntax highlighting
- Composite layouts with drag-to-resize
- Real-time cost overlay

### Slack

Compact rendering using Block Kit:

```json
{
  "blocks": [
    {
      "type": "header",
      "text": { "type": "plain_text", "text": "Ship Design Report" }
    },
    {
      "type": "image",
      "image_url": "https://cdn.temir.ai/outputs/run_123/cross-section.png",
      "alt_text": "Ship cross-section drawing"
    },
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": "*Structural Analysis*\nMax stress: 156 MPa\nSafety factor: 2.1\nClassification: A1"
      }
    },
    {
      "type": "actions",
      "elements": [
        { "type": "button", "text": { "type": "plain_text", "text": "View Full Report" }, "url": "..." },
        { "type": "button", "text": { "type": "plain_text", "text": "View Receipt" }, "url": "..." }
      ]
    }
  ]
}
```

Interactive content falls back to "View in Console" button with a link.

### API

Raw output data with render hints:

```json
{
  "outputs": [
    {
      "name": "cross_section",
      "content_type": "image/svg+xml",
      "data_url": "https://cdn.temir.ai/outputs/run_123/cross-section.svg",
      "render_hint": {
        "mode": "interactive",
        "viewer": "svg_pan_zoom",
        "initial_zoom": 1.0
      }
    },
    {
      "name": "structural_report",
      "content_type": "application/json",
      "data": { "max_stress_mpa": 156, "safety_factor": 2.1 },
      "render_hint": {
        "mode": "static",
        "viewer": "json_table"
      }
    }
  ],
  "composite_layout": {
    "type": "grid",
    "sections": [
      { "output": "cross_section", "row": 0, "col": 0, "colSpan": 2 },
      { "output": "structural_report", "row": 1, "col": 0 }
    ]
  }
}
```

### Embed

Sandboxed rendering with restricted APIs:

- Same renderers as Console but in an iframe sandbox
- `postMessage` communication with host page
- CSP headers restrict external resource loading
- No direct API access (proxied through host)

## 8) Export System

All rendered content can be exported to standard formats:

| Output Type | Export Formats |
| --- | --- |
| Text/Markdown | PDF, DOCX, TXT, HTML |
| Image | PNG, SVG, WebP, PDF |
| Chart | PNG, SVG, CSV (data), PDF |
| 3D Model | GLTF, OBJ, STL, STEP |
| Audio | WAV, MP3, FLAC |
| Video | MP4, WebM |
| Composite | PDF (full report), ZIP (all assets) |

Export is a platform-level capability, not a renderer responsibility. The engine can generate export packages from any render state.

## 9) Implementation Sequence

| Phase | Milestone | Description |
| --- | --- | --- |
| **4a** | Render type system | Content type detection, render mode resolution |
| **4b** | Static renderers | Text, image, audio, video, JSON, PDF viewers |
| **4c** | Streaming text renderer | Token-by-token text rendering |
| **4d** | Progressive image renderer | Low-res → high-res image rendering |
| **4e** | Composite layout engine | Multi-output assembly and layout |
| **4f** | Interactive renderers | Pan/zoom image, 3D viewer, chart interaction |
| **4g** | Reactive renderer | Parameter-driven re-invocation |
| **4h** | Surface adapters | Slack Block Kit, API render hints, Embed sandbox |
| **4i** | Export system | PDF, image, data export for all content types |

## 10) Implementation Checklist

- [ ] Define render type system and `RenderComponent` interface
- [ ] Implement content type detector
- [ ] Implement render mode resolver
- [ ] Build static renderers (text, image, JSON, PDF, audio, video)
- [ ] Build streaming text renderer
- [ ] Build progressive image renderer
- [ ] Build composite layout engine
- [ ] Build interactive renderers (image viewer, 3D viewer, chart)
- [ ] Build reactive renderer (parameter tweaker)
- [ ] Implement surface-specific adapters (Slack Block Kit, API hints)
- [ ] Implement export system
- [ ] Add render state to WebSocket event stream
- [ ] Build cost overlay component
- [ ] Add renderer registry and plugin system

## Related Documents

- [Temir AI Vision](./temir-ai-vision.md) — Strategic context
- [Universal Model Adapter](./universal-model-adapter.md) — Output source
- [Live Receipt Stream](./live-receipt-stream.md) — Cost overlay data
- [Design System](./design-system.md) — UI component library

## Changelog

- March 2026: Initial specification.
