import { CatalogHelperSchema, CreateRunResponseSchema, GetRunResponseSchema, HostedAppSchema, ReceiptSummarySchema } from '@ac/schemas';
import type { HelperManifest } from '@ac/types';
import type { components } from './generated';
import { z } from 'zod';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const rawBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
const DEFAULT_BASE_URL = rawBaseUrl.includes('/v1')
  ? rawBaseUrl
  : `${rawBaseUrl.replace(/\/$/, '')}/v1`;

export type RunSourceDto = 'n8n' | 'openai_workflow' | 'external_http' | 'huggingface_model';
export type RunSurface = 'console' | 'hosted' | 'embed' | 'api' | 'slack';

export type CreateRunPayload = components['schemas']['CreateRunRequest'];
export type CreateRunResponse = components['schemas']['CreateRunResponse'];
export type RunEvent = components['schemas']['RunEvent'];
export type ReceiptSummary = components['schemas']['ReceiptSummary'];
export type GetRunResponse = components['schemas']['GetRunResponse'];
export type CatalogHelper = components['schemas']['CatalogHelper'] & { manifest: HelperManifest };
export type HostedAppResponse = components['schemas']['HostedApp'] & { manifest: HelperManifest };

function buildUrl(path: string): string {
  const base = DEFAULT_BASE_URL.replace(/\/$/, '');
  const trimmedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${trimmedPath}`;
}

function parseWithSchema<T>(schema: z.ZodType<T>, data: unknown, path: string): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new Error(`Invalid response from ${path}: ${parsed.error.message}`);
  }
  return parsed.data;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  schema?: z.ZodType<T>,
): Promise<T> {
  const url = buildUrl(path);
  const headers: HeadersInit = {
    'content-type': 'application/json',
    ...(options.headers ?? {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed with status ${response.status}`);
  }

  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    const json = (await response.json()) as unknown;
    return schema ? parseWithSchema(schema, json, path) : (json as T);
  }
  const text = await response.text();
  return schema ? parseWithSchema(schema, text, path) : ((text as unknown) as T);
}

export async function createRun(
  payload: CreateRunPayload,
  token?: string,
): Promise<CreateRunResponse> {
  return apiFetch<CreateRunResponse>('/runs', {
    method: 'POST' satisfies HttpMethod,
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    body: JSON.stringify(payload),
  }, CreateRunResponseSchema);
}

export async function getRun(runId: string, token?: string): Promise<GetRunResponse> {
  return apiFetch<GetRunResponse>(`/runs/${runId}`, {
    method: 'GET' satisfies HttpMethod,
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    cache: 'no-store',
  }, GetRunResponseSchema);
}

export async function getRunReceipt(runId: string, token?: string): Promise<ReceiptSummary> {
  return apiFetch<ReceiptSummary>(`/runs/${runId}/receipt`, {
    method: 'GET' satisfies HttpMethod,
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    cache: 'no-store',
  }, ReceiptSummarySchema);
}

export async function getCatalogHelpers(token?: string): Promise<CatalogHelper[]> {
  return apiFetch<CatalogHelper[]>('/catalog/helpers', {
    method: 'GET' satisfies HttpMethod,
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    cache: 'no-store',
  }, z.array(CatalogHelperSchema));
}

export async function getCatalogHelper(
  helperId: string,
  version?: string,
  token?: string,
): Promise<CatalogHelper> {
  const path = version ? `/catalog/helpers/${helperId}?version=${encodeURIComponent(version)}` : `/catalog/helpers/${helperId}`;
  return apiFetch<CatalogHelper>(path, {
    method: 'GET' satisfies HttpMethod,
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    cache: 'no-store',
  }, CatalogHelperSchema);
}

export async function getHostedAppBySubdomain(
  subdomain: string,
  token?: string,
): Promise<HostedAppResponse> {
  return apiFetch<HostedAppResponse>(`/hosted-apps/${subdomain}`, {
    method: 'GET' satisfies HttpMethod,
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    cache: 'no-store',
  }, HostedAppSchema);
}
