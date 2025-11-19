const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

export type RunSourceDto = 'n8n' | 'openai_workflow' | 'external_http' | 'huggingface_model';

export interface CreateRunPayload {
  installId: string;
  helperId: string;
  helperVersion: string;
  source: RunSourceDto;
  surface?: 'console' | 'hosted' | 'embed' | 'api' | 'slack';
  priceMinor: number;
  currency: string;
  inputs: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface CreateRunResponse {
  runId: string;
  status: string;
  surface: string;
  priceMinor: number;
  currency: string;
  outputs: Record<string, unknown>;
  receiptId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RunEvent {
  eventId: string;
  runId: string;
  status: string;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

export interface ReceiptSummary {
  receiptId: string;
  hostId: string;
  createdAt: string;
  json: Record<string, unknown>;
  pdfUrl?: string | null;
}

export interface GetRunResponse {
  run: {
    runId: string;
    status: string;
    surface: string;
    priceMinor: number;
    currency: string;
    outputs: Record<string, unknown>;
    receiptId?: string | null;
    createdAt: string;
    updatedAt: string;
  };
  receipt?: ReceiptSummary | null;
  events: RunEvent[];
}

export async function createRun(
  payload: CreateRunPayload,
  token?: string,
): Promise<CreateRunResponse> {
  const response = await fetch(`${API_BASE_URL}/runs`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || 'Failed to create run');
  }
  return (await response.json()) as CreateRunResponse;
}

export async function getRun(runId: string, token?: string): Promise<GetRunResponse> {
  const response = await fetch(`${API_BASE_URL}/runs/${runId}`, {
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    cache: 'no-store',
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || 'Failed to fetch run');
  }
  return (await response.json()) as GetRunResponse;
}
