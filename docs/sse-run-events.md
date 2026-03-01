# Server-Sent Events (SSE) for Run Status Updates

Status: Active  
Owner: Platform

This document describes the SSE implementation for real-time run status updates, replacing polling for better UX and reduced server load.

## Overview

SSE provides server-push updates for run status changes, enabling:

- **Instant updates** - No polling delay
- **Reduced server load** - One connection per client, not N requests
- **Better UX** - Immediate feedback on status transitions
- **Battery friendly** - No repeated HTTP requests

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                      Event Flow                                  │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  Temporal Worker                                                 │
│       │                                                          │
│       ▼                                                          │
│  POST /internal/runs/:id/transition                             │
│       │                                                          │
│       ▼                                                          │
│  RunsService.transitionStatus()                                 │
│       │                                                          │
│       ├──► Database update                                      │
│       │                                                          │
│       └──► RunEventsEmitter.emit()                              │
│                    │                                             │
│                    ▼                                             │
│            ┌──────────────────────┐                             │
│            │  RunEventsEmitter    │                             │
│            │  (EventEmitter)      │                             │
│            └──────────┬───────────┘                             │
│                       │                                          │
│            ┌──────────┴───────────┐                             │
│            │                      │                              │
│       Per-Run Channel      Tenant Channel                       │
│       run:${runId}         tenant:${tenantId}                   │
│            │                      │                              │
│            ▼                      ▼                              │
│  GET /runs/:id/events      GET /runs/events                     │
│            │                      │                              │
│            ▼                      ▼                              │
│        Client                 Dashboard                          │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

## API Endpoints

### Subscribe to Run Events

```
GET /v1/runs/:runId/events?tenantId=<tenantId>
Authorization: Bearer <token>
Accept: text/event-stream
```

**Response**: Server-Sent Events stream

Events sent:

- `status` - Run status update
- `complete` - Run reached terminal state (connection closes)

Example response:

```
event: status
data: {"runId":"run_abc","status":"pending","tenantId":"tenant_xyz","timestamp":"2024-01-15T10:00:00Z"}

:ping 1705312800000

event: status
data: {"runId":"run_abc","status":"running","tenantId":"tenant_xyz","timestamp":"2024-01-15T10:00:01Z"}

:ping 1705312830000

event: status
data: {"runId":"run_abc","status":"succeeded","tenantId":"tenant_xyz","timestamp":"2024-01-15T10:00:05Z","outputs":{"result":"..."}}

event: complete
data: {"runId":"run_abc","finalStatus":"succeeded"}

```

### Subscribe to Tenant Events

```
GET /v1/runs/events?tenantId=<tenantId>
Authorization: Bearer <token>
Accept: text/event-stream
```

Receives all run events for the tenant. Does not auto-close.

Events sent:

- `connected` - Connection established
- `status` - Run status update (for any run)

## Event Payloads

### RunStatusEvent

```typescript
interface RunStatusEvent {
  runId: string;
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'refunded';
  tenantId: string;
  timestamp: string; // ISO 8601
  outputs?: Record<string, unknown>;
  error?: {
    reason: string;
    message: string;
  } | null;
  receiptId?: string | null;
  detail?: Record<string, unknown>;
}
```

### RunCompleteEvent

```typescript
interface RunCompleteEvent {
  runId: string;
  finalStatus: string;
}
```

## Client Usage

### Native EventSource

```javascript
const url = new URL('/v1/runs/run_abc/events', apiBaseUrl);
url.searchParams.set('tenantId', 'tenant_xyz');

const eventSource = new EventSource(url, {
  // Note: EventSource doesn't support custom headers
  // Auth must be via query param or cookie
});

eventSource.addEventListener('status', (e) => {
  const event = JSON.parse(e.data);
  console.log(`Run ${event.runId} is now ${event.status}`);
});

eventSource.addEventListener('complete', (e) => {
  const event = JSON.parse(e.data);
  console.log(`Run completed with status: ${event.finalStatus}`);
  eventSource.close();
});

eventSource.onerror = (e) => {
  console.error('SSE connection error', e);
};
```

### React Hook (useRunSse)

```tsx
import { useRunSse } from '@/features/run-engine';

function RunStatus({ runId, tenantId }) {
  const { connectionState, latestEvent, isComplete, finalStatus } = useRunSse({
    apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL!,
    runId,
    tenantId,
    getAuthToken: () => clerk.session?.getToken(),
    onStatus: (event) => {
      console.log('Status update:', event.status);
    },
    onComplete: (event) => {
      console.log('Run complete:', event.finalStatus);
    },
  });

  if (connectionState === 'connecting') {
    return <div>Connecting...</div>;
  }

  if (isComplete) {
    return <div>Completed: {finalStatus}</div>;
  }

  return <div>Status: {latestEvent?.status ?? 'unknown'}</div>;
}
```

### React Hook (useTenantRunSse)

```tsx
import { useTenantRunSse } from '@/features/run-engine';

function Dashboard({ tenantId }) {
  const { connectionState, events } = useTenantRunSse({
    apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL!,
    tenantId,
    getAuthToken: () => clerk.session?.getToken(),
    onStatus: (event) => {
      toast(`Run ${event.runId} is now ${event.status}`);
    },
  });

  return (
    <div>
      <div>Connection: {connectionState}</div>
      <div>Recent events: {events.length}</div>
    </div>
  );
}
```

## Heartbeat

The server sends a heartbeat comment every 30 seconds:

```
:ping 1705312800000
```

This keeps the connection alive and helps detect dead connections.

## Connection Management

### Client Reconnection

The `useRunSse` hook handles reconnection automatically:

- Exponential backoff starting at 1 second
- Maximum 5 reconnection attempts
- Resets on successful reconnection

### Server-Side

- Connection timeout disabled (`res.setTimeout(0)`)
- `X-Accel-Buffering: no` header for nginx compatibility
- Cleanup on client disconnect

## Tenant Isolation

All SSE endpoints enforce tenant isolation:

1. `ClerkAuthGuard` verifies JWT authentication
2. `TenantGuard` verifies user has access to tenant
3. Run ownership verified against tenant

## Horizontal Scaling (Redis Pub/Sub)

**Status:** ✅ Implemented

The event bus now supports Redis pub/sub for horizontal scaling across multiple API instances.

### Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Redis Pub/Sub Architecture                           │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  API Instance 1                         API Instance 2                   │
│  ┌─────────────────┐                   ┌─────────────────┐              │
│  │ RunEventsEmitter│                   │ RunEventsEmitter│              │
│  └────────┬────────┘                   └────────┬────────┘              │
│           │                                      │                       │
│           ▼                                      ▼                       │
│  ┌─────────────────┐                   ┌─────────────────┐              │
│  │  IRunEventBus   │                   │  IRunEventBus   │              │
│  │  (Redis impl)   │                   │  (Redis impl)   │              │
│  └────────┬────────┘                   └────────┬────────┘              │
│           │                                      │                       │
│           └──────────────┬───────────────────────┘                       │
│                          │                                               │
│                          ▼                                               │
│              ┌───────────────────────┐                                  │
│              │    Redis Pub/Sub      │                                  │
│              │  ac:run:{runId}       │                                  │
│              │  ac:tenant:{tenantId} │                                  │
│              └───────────────────────┘                                  │
│                          │                                               │
│           ┌──────────────┴──────────────┐                               │
│           │                             │                                │
│           ▼                             ▼                                │
│  ┌─────────────────┐           ┌─────────────────┐                      │
│  │ Local Emitter   │           │ Local Emitter   │                      │
│  └────────┬────────┘           └────────┬────────┘                      │
│           │                             │                                │
│           ▼                             ▼                                │
│     SSE Clients                   SSE Clients                            │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

### Configuration

```bash
# Environment Variables

# Auto mode (default): Uses Redis if REDIS_URL is set, otherwise in-memory
EVENT_BUS_MODE=auto

# Force Redis (for production with horizontal scaling)
REDIS_URL=redis://localhost:6379
EVENT_BUS_MODE=redis

# Force in-memory (for local development)
EVENT_BUS_MODE=memory

# Optional: Custom key prefix (default: "ac")
EVENT_BUS_KEY_PREFIX=myapp
```

### Implementation

The event bus is abstracted via `IRunEventBus` interface with two implementations:

**InMemoryRunEventBus** (single instance):

```typescript
// Uses Node.js EventEmitter
// Channels: run:{runId}, tenant:{tenantId}
```

**RedisRunEventBus** (horizontal scaling):

```typescript
// Uses Redis pub/sub with local bridge
// Channels: ac:run:{runId}, ac:tenant:{tenantId}
// Graceful fallback if Redis unavailable
```

### Redis Channel Structure

| Channel                | Description               |
| ---------------------- | ------------------------- |
| `ac:run:{runId}`       | Events for a specific run |
| `ac:tenant:{tenantId}` | All events for a tenant   |

### Fallback Behavior

If Redis connection fails:

1. Events are still delivered locally (within same instance)
2. Warning logged for each failed publish
3. Automatic reconnection attempts
4. No impact on API health

### Dependency

```bash
# Add ioredis for Redis support
cd apps/api && pnpm add ioredis
```

If `ioredis` is not installed, the bus automatically falls back to in-memory mode with a warning.

### Phase 2: Dedicated SSE Service

For very high scale (>10k concurrent connections):

- Separate SSE service with WebSocket internally
- API publishes to message queue (Redis/Kafka)
- SSE service consumes and broadcasts

## Fallback to Polling

When SSE is unavailable (e.g., proxy issues), clients should fall back to polling:

```typescript
const { status, connection, result, run } = useRunEngine({
  // ... options
  preferSse: true, // Try SSE first, fall back to polling
});
```

## Monitoring

Key metrics to track:

- Active SSE connections per instance
- Event delivery latency
- Connection error rate
- Reconnection attempts

```typescript
// Exposed via /health or metrics endpoint
{
  "sse": {
    "activeConnections": 42,
    "eventsEmittedTotal": 12345,
    "connectionErrors": 3
  }
}
```

## Security Considerations

1. **Authentication**: SSE connections require valid JWT
2. **Tenant isolation**: Events only delivered to authorized users
3. **Connection limits**: Max listeners per event to prevent DoS
4. **No sensitive data in URLs**: Token passed via query param secured by HTTPS

## Browser Support

SSE is supported in all modern browsers:

- Chrome 6+
- Firefox 6+
- Safari 5+
- Edge 79+
- Opera 11+

For older browsers, fall back to polling via `useRunEngine`.

## Evolution: Bidirectional Channel (Agent Interaction Protocol)

> **February 2026**: SSE is upgraded with a parallel **WebSocket channel** for bidirectional communication, enabling mid-run interactions (Layer 1 of agent evolution).

### Why WebSocket

SSE is inherently unidirectional (server → client). For interaction streams, clients must be able to:

1. **Receive** interaction requests from the running helper
2. **Send** interaction responses back to the workflow

While the REST API (`POST /v1/runs/:id/interactions/:interactionId`) supports response submission, WebSocket provides a lower-latency, real-time alternative — especially important for agent-to-agent communication where round-trip time matters.

### WebSocket Channel

```
WS /v1/runs/:runId/stream?tenantId=xxx&token=<jwt>
```

**Server → Client events** (superset of SSE events):

| Event | Description |
| --- | --- |
| `status` | Run status changed |
| `complete` | Run reached terminal state |
| `interaction_requested` | Helper requests mid-run input |
| `interaction_responded` | Response received (confirmation) |
| `interaction_timeout` | Interaction timed out |
| `sub_agent_started` | Child run spawned (Layer 2) |
| `sub_agent_completed` | Child run finished (Layer 2) |
| `output_chunk` | Streaming output chunk |
| `memory_written` | Memory entry committed (Layer 3) |

**Client → Server messages:**

| Message | Description |
| --- | --- |
| `interaction_response` | Respond to an interaction request |
| `abort` | Abort the run |

### SSE Backward Compatibility

Existing SSE endpoints remain fully operational. The WebSocket channel is additive:

- SSE clients see `awaiting_interaction` in status events and use REST to respond
- WebSocket clients get real-time bidirectional streaming
- Both channels share the same underlying Redis pub/sub event bus

### Redis Channel Additions

| Channel | Description |
| --- | --- |
| `ac:interaction:{runId}` | Interaction events for a specific run |
| `ac:interactions:{tenantId}` | All pending interactions for a tenant |

### Implementation Notes

- WebSocket connections share the same auth (JWT), tenant isolation, and connection management as SSE
- The `RunEventsEmitter` facade is extended with interaction-specific event types
- WebSocket is preferred for Console and API clients; Slack continues using webhooks + REST

See `docs/interaction-streams.md` for the full interaction streams design.
See `docs/agent-interaction-protocol.md` for the architectural decision record.
