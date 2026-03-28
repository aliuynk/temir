import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * SSE event types from the server.
 */
export type SseEventType = 'status' | 'complete' | 'connected';

/**
 * Run status event from SSE.
 */
export interface RunStatusSseEvent {
  runId: string;
  status: string;
  tenantId: string;
  timestamp: string;
  outputs?: Record<string, unknown>;
  error?: Record<string, unknown> | null;
  receiptId?: string | null;
  detail?: Record<string, unknown> | null;
}

/**
 * Complete event from SSE.
 */
export interface RunCompleteSseEvent {
  runId: string;
  finalStatus: string;
}

/**
 * Connection state for SSE.
 */
export type SseConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error' | 'closed';

/**
 * Options for useRunSse hook.
 */
export interface UseRunSseOptions {
  /**
   * Base URL for the API (e.g., http://localhost:4000/v1).
   */
  apiBaseUrl: string;

  /**
   * Run ID to subscribe to.
   */
  runId: string;

  /**
   * Tenant ID for authorization.
   */
  tenantId: string;

  /**
   * Function to get auth token.
   */
  getAuthToken: () => Promise<string | null | undefined>;

  /**
   * Callback when status changes.
   */
  onStatus?: (event: RunStatusSseEvent) => void;

  /**
   * Callback when run completes.
   */
  onComplete?: (event: RunCompleteSseEvent) => void;

  /**
   * Callback on connection error.
   */
  onError?: (error: Error) => void;

  /**
   * Auto-reconnect on disconnection. Default: true.
   */
  autoReconnect?: boolean;

  /**
   * Max reconnect attempts. Default: 5.
   */
  maxReconnectAttempts?: number;

  /**
   * Reconnect delay in ms (exponential backoff base). Default: 1000.
   */
  reconnectDelayMs?: number;

  /**
   * Whether the hook should maintain an active SSE connection.
   * Default: true.
   */
  enabled?: boolean;
}

/**
 * Return type for useRunSse hook.
 */
export interface UseRunSseResult {
  /**
   * Current connection state.
   */
  connectionState: SseConnectionState;

  /**
   * Latest status event received.
   */
  latestEvent: RunStatusSseEvent | null;

  /**
   * All events received in order.
   */
  events: RunStatusSseEvent[];

  /**
   * Whether the run has completed (terminal status).
   */
  isComplete: boolean;

  /**
   * Final status if complete.
   */
  finalStatus: string | null;

  /**
   * Manually close the connection.
   */
  close: () => void;

  /**
   * Manually reconnect.
   */
  reconnect: () => void;
}

/**
 * Hook for subscribing to real-time run status updates via SSE.
 *
 * This hook manages the EventSource connection, handles reconnection,
 * and provides a clean interface for consuming run events.
 *
 * @example
 * ```tsx
 * const { connectionState, latestEvent, isComplete } = useRunSse({
 *   apiBaseUrl: 'http://localhost:4000/v1',
 *   runId: 'run_xxx',
 *   tenantId: 'tenant_xxx',
 *   getAuthToken: () => clerk.session?.getToken(),
 *   onStatus: (event) => console.log('Status:', event.status),
 *   onComplete: () => console.log('Run complete!'),
 * });
 * ```
 */
export function useRunSse(options: UseRunSseOptions): UseRunSseResult {
  const {
    apiBaseUrl,
    runId,
    tenantId,
    getAuthToken,
    onStatus,
    onComplete,
    onError,
    autoReconnect = true,
    maxReconnectAttempts = 5,
    reconnectDelayMs = 1000,
    enabled = true,
  } = options;

  const [connectionState, setConnectionState] = useState<SseConnectionState>('disconnected');
  const [latestEvent, setLatestEvent] = useState<RunStatusSseEvent | null>(null);
  const [events, setEvents] = useState<RunStatusSseEvent[]>([]);
  const [isComplete, setIsComplete] = useState(false);
  const [finalStatus, setFinalStatus] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const mountedRef = useRef(true);

  const close = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setConnectionState('closed');
  }, []);

  const connect = useCallback(async () => {
    if (!enabled) {
      close();
      return;
    }

    // Close existing connection
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    if (!mountedRef.current) return;

    setConnectionState('connecting');

    try {
      // Get auth token
      const token = await getAuthToken();

      // Build URL with auth token as query param (SSE doesn't support headers)
      // Note: In production, consider using a short-lived token or ticket system
      const url = new URL(`${apiBaseUrl}/runs/${runId}/events`);
      url.searchParams.set('tenantId', tenantId);
      if (token) {
        url.searchParams.set('token', token);
      }

      // Create EventSource
      // Note: Native EventSource doesn't support custom headers
      // We're passing token via query string (secured by HTTPS in production)
      const eventSource = new EventSource(url.toString());
      eventSourceRef.current = eventSource;

      eventSource.onopen = () => {
        if (!mountedRef.current) return;
        setConnectionState('connected');
        reconnectAttemptsRef.current = 0;
      };

      eventSource.addEventListener('status', (e: MessageEvent) => {
        if (!mountedRef.current) return;

        try {
          const event = JSON.parse(e.data) as RunStatusSseEvent;
          setLatestEvent(event);
          setEvents((prev) => [...prev, event]);
          onStatus?.(event);
        } catch (err) {
          console.error('Failed to parse SSE status event:', err);
        }
      });

      eventSource.addEventListener('complete', (e: MessageEvent) => {
        if (!mountedRef.current) return;

        try {
          const event = JSON.parse(e.data) as RunCompleteSseEvent;
          setIsComplete(true);
          setFinalStatus(event.finalStatus);
          setConnectionState('closed');
          onComplete?.(event);

          // Close connection on completion
          eventSource.close();
          eventSourceRef.current = null;
        } catch (err) {
          console.error('Failed to parse SSE complete event:', err);
        }
      });

      eventSource.onerror = (e) => {
        if (!mountedRef.current) return;

        console.error('SSE connection error:', e);
        setConnectionState('error');

        eventSource.close();
        eventSourceRef.current = null;

        // Attempt reconnection if not complete
        if (autoReconnect && !isComplete && reconnectAttemptsRef.current < maxReconnectAttempts) {
          const delay = reconnectDelayMs * Math.pow(2, reconnectAttemptsRef.current);
          reconnectAttemptsRef.current += 1;

          console.log(`SSE reconnecting in ${delay}ms (attempt ${reconnectAttemptsRef.current})`);

          setTimeout(() => {
            if (mountedRef.current && !isComplete) {
              connect();
            }
          }, delay);
        } else {
          onError?.(new Error('SSE connection failed'));
        }
      };
    } catch (err) {
      setConnectionState('error');
      onError?.(err instanceof Error ? err : new Error('Failed to connect'));
    }
  }, [
    apiBaseUrl,
    runId,
    tenantId,
    getAuthToken,
    onStatus,
    onComplete,
    onError,
    autoReconnect,
    maxReconnectAttempts,
    reconnectDelayMs,
    enabled,
    isComplete,
    close,
  ]);

  const reconnect = useCallback(() => {
    reconnectAttemptsRef.current = 0;
    setIsComplete(false);
    setFinalStatus(null);
    connect();
  }, [connect]);

  // Connect on mount
  useEffect(() => {
    mountedRef.current = true;
    if (!enabled) {
      return () => {
        mountedRef.current = false;
        if (eventSourceRef.current) {
          eventSourceRef.current.close();
          eventSourceRef.current = null;
        }
      };
    }

    connect();

    return () => {
      mountedRef.current = false;
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, [connect, enabled]);

  return {
    connectionState,
    latestEvent,
    events,
    isComplete,
    finalStatus,
    close,
    reconnect,
  };
}

/**
 * Hook for subscribing to all tenant run events via SSE.
 *
 * Useful for dashboards showing all active runs.
 */
export interface UseTenantRunSseOptions {
  apiBaseUrl: string;
  tenantId: string;
  getAuthToken: () => Promise<string | null | undefined>;
  onStatus?: (event: RunStatusSseEvent) => void;
  onError?: (error: Error) => void;
}

export function useTenantRunSse(options: UseTenantRunSseOptions) {
  const { apiBaseUrl, tenantId, getAuthToken, onStatus, onError } = options;

  const [connectionState, setConnectionState] = useState<SseConnectionState>('disconnected');
  const [events, setEvents] = useState<RunStatusSseEvent[]>([]);
  const eventSourceRef = useRef<EventSource | null>(null);
  const mountedRef = useRef(true);

  const close = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setConnectionState('closed');
  }, []);

  const connect = useCallback(async () => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    if (!mountedRef.current) return;

    setConnectionState('connecting');

    try {
      const token = await getAuthToken();

      const url = new URL(`${apiBaseUrl}/runs/events`);
      url.searchParams.set('tenantId', tenantId);
      if (token) {
        url.searchParams.set('token', token);
      }

      const eventSource = new EventSource(url.toString());
      eventSourceRef.current = eventSource;

      eventSource.onopen = () => {
        if (!mountedRef.current) return;
        setConnectionState('connected');
      };

      eventSource.addEventListener('status', (e: MessageEvent) => {
        if (!mountedRef.current) return;

        try {
          const event = JSON.parse(e.data) as RunStatusSseEvent;
          setEvents((prev) => [...prev.slice(-99), event]); // Keep last 100 events
          onStatus?.(event);
        } catch (err) {
          console.error('Failed to parse SSE status event:', err);
        }
      });

      eventSource.onerror = () => {
        if (!mountedRef.current) return;
        setConnectionState('error');
        onError?.(new Error('SSE connection failed'));
      };
    } catch (err) {
      setConnectionState('error');
      onError?.(err instanceof Error ? err : new Error('Failed to connect'));
    }
  }, [apiBaseUrl, tenantId, getAuthToken, onStatus, onError]);

  useEffect(() => {
    mountedRef.current = true;
    connect();

    return () => {
      mountedRef.current = false;
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, [connect]);

  return {
    connectionState,
    events,
    close,
    reconnect: connect,
  };
}
