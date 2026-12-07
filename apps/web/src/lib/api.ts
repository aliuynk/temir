import type { Jwks, SignedCheckpoint, SignedReceipt } from 'temir-receipt';

import type {
  AgentInput,
  AgentRecord,
  Billing,
  Catalog,
  Generation,
  Overview,
  ReceiptQuery,
  ReceiptRow,
  RouteInput,
  RouteSummary,
  Source,
  WorkspaceInfo,
} from './types';

const STORAGE_KEY = 'temir.admin_key';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function storedAdminKey(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}

export function storeAdminKey(key: string | null): void {
  if (key) localStorage.setItem(STORAGE_KEY, key);
  else localStorage.removeItem(STORAGE_KEY);
}

export function workspaceFromKey(key: string): string | null {
  return /^tma_(w[0-9A-Za-z]{11})_[0-9A-Za-z]{32}$/.exec(key.trim())?.[1] ?? null;
}

export async function createWorkspace(
  name: string,
): Promise<{ workspace: { id: string; name: string }; admin_key: string }> {
  const res = await fetch('/api/workspaces', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok)
    throw new ApiError(res.status, body.error ?? `could not create workspace (${res.status})`);
  return body as { workspace: { id: string; name: string }; admin_key: string };
}

export async function fetchPublicReceipt(ws: string, id: string): Promise<SignedReceipt> {
  const res = await fetch(`/api/r/${encodeURIComponent(ws)}/${encodeURIComponent(id)}`);
  if (!res.ok)
    throw new ApiError(
      res.status,
      res.status === 404 ? 'Receipt not found' : `Could not load receipt (${res.status})`,
    );
  return (await res.json()) as SignedReceipt;
}

export async function fetchJwks(issuer = ''): Promise<Jwks> {
  const res = await fetch(`${issuer}/.well-known/temir-keys.json`);
  if (!res.ok) throw new ApiError(res.status, 'Could not load signing keys');
  return (await res.json()) as Jwks;
}

let catalogCache: Promise<Catalog> | undefined;

/** The catalogue of models Temir sells. Public, and the same for every workspace. */
export function fetchCatalog(): Promise<Catalog> {
  catalogCache ??= fetch('/api/catalog').then(async (res) => {
    if (!res.ok) {
      catalogCache = undefined;
      throw new ApiError(res.status, 'Could not load the model catalogue');
    }
    return (await res.json()) as Catalog;
  });
  return catalogCache;
}

export class ApiSource implements Source {
  readonly mode = 'live' as const;
  readonly issuer = window.location.origin;
  readonly workspaceId: string;

  constructor(private readonly adminKey: string) {
    this.workspaceId = workspaceFromKey(adminKey) ?? '';
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`/api/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${this.adminKey}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const json = text ? (JSON.parse(text) as unknown) : null;
    if (res.status === 401 && storedAdminKey() === this.adminKey) {
      // The key was revoked or belongs to a workspace that no longer exists.
      storeAdminKey(null);
      window.location.assign('/signin');
    }
    if (!res.ok)
      throw new ApiError(
        res.status,
        (json as { error?: string } | null)?.error ?? `Request failed (${res.status})`,
      );
    return json as T;
  }

  overview = () => this.call<Overview>('GET', '/overview');
  receipts = (query: ReceiptQuery) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query))
      if (v !== undefined && v !== '') params.set(k, String(v));
    return this.call<{ rows: ReceiptRow[]; next: number | null }>('GET', `/receipts?${params}`);
  };
  receipt = (id: string) => this.call<SignedReceipt>('GET', `/receipts/${encodeURIComponent(id)}`);
  createAgent = (input: AgentInput) =>
    this.call<{ agent: AgentRecord; key: { id: string; key: string; hint: string } }>(
      'POST',
      '/agents',
      input,
    );
  updateAgent = (id: string, input: AgentInput) =>
    this.call<AgentRecord>('PATCH', `/agents/${id}`, input);
  archiveAgent = async (id: string) => {
    await this.call('DELETE', `/agents/${id}`);
  };
  createKey = (agentId: string) =>
    this.call<{ id: string; key: string; hint: string }>('POST', `/agents/${agentId}/keys`);
  revokeKey = async (id: string) => {
    await this.call('DELETE', `/keys/${id}`);
  };
  createRoute = (input: RouteInput) => this.call<RouteSummary>('POST', '/routes', input);
  updateRoute = (id: string, input: RouteInput) =>
    this.call<RouteSummary>('PATCH', `/routes/${id}`, input);
  deleteRoute = async (id: string) => {
    await this.call('DELETE', `/routes/${id}`);
  };
  workspace = () => this.call<WorkspaceInfo>('GET', '/workspace');
  updateWorkspace = (input: Partial<WorkspaceInfo>) =>
    this.call<WorkspaceInfo>('PATCH', '/workspace', input);
  checkpoint = () => this.call<SignedCheckpoint>('GET', '/checkpoint');
  keys = () => fetchJwks();
  catalog = () => fetchCatalog();
  billing = () => this.call<Billing>('GET', '/billing');
  checkout = (amountUsd: number) =>
    this.call<{ checkout_url: string }>('POST', '/billing/checkout', { amount_usd: amountUsd });
  generations = async () =>
    (await this.call<{ data: Generation[] }>('GET', '/generations?limit=50')).data;
  exportReceipts = async () => {
    const res = await fetch('/api/v1/export', {
      headers: { authorization: `Bearer ${this.adminKey}` },
    });
    if (!res.ok) throw new ApiError(res.status, 'Export failed');
    return res.text();
  };

  subscribe(listener: (row: ReceiptRow) => void): () => void {
    let socket: WebSocket | null = null;
    let closed = false;
    let retry = 1000;
    let ping: ReturnType<typeof setInterval> | undefined;
    const connect = () => {
      const url = new URL('/api/v1/live', window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('key', this.adminKey);
      socket = new WebSocket(url);
      socket.onopen = () => {
        retry = 1000;
        ping = setInterval(
          () => socket?.readyState === WebSocket.OPEN && socket.send('ping'),
          25_000,
        );
      };
      socket.onmessage = (event) => {
        if (event.data === 'pong') return;
        try {
          const message = JSON.parse(String(event.data)) as { type: string; row: ReceiptRow };
          if (message.type === 'receipt') listener(message.row);
        } catch {
          // ignore malformed frames
        }
      };
      socket.onclose = () => {
        clearInterval(ping);
        if (closed) return;
        setTimeout(connect, retry);
        retry = Math.min(retry * 2, 30_000);
      };
    };
    connect();
    return () => {
      closed = true;
      clearInterval(ping);
      socket?.close();
    };
  }
}
