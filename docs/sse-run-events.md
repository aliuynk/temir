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
  timestamp: string;          // ISO 8601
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
    apiBaseUrl: process.env.NEXT_PUBLIC_API_URL!,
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
    apiBaseUrl: process.env.NEXT_PUBLIC_API_URL!,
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

## Scalability Path

Current implementation uses in-process EventEmitter. For horizontal scaling:

### Phase 1: Redis Pub/Sub

```typescript
// RunEventsEmitter with Redis backend
class RedisRunEventsEmitter {
  private redis: Redis;
  private subscriber: Redis;
  private localEmitter = new EventEmitter();

  async emit(event: RunStatusEvent) {
    // Publish to Redis
    await this.redis.publish(`run:${event.runId}`, JSON.stringify(event));
    await this.redis.publish(`tenant:${event.tenantId}`, JSON.stringify(event));
  }

  subscribe(runId: string, listener: RunEventListener) {
    // Subscribe to Redis channel
    this.subscriber.subscribe(`run:${runId}`);
    
    // Bridge to local emitter
    this.subscriber.on('message', (channel, message) => {
      if (channel === `run:${runId}`) {
        listener(JSON.parse(message));
      }
    });
  }
}
```

### Phase 2: Dedicated SSE Service

For very high scale:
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

