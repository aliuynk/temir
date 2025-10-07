export type MinorCurrency = number; // cents

export interface HelperManifest {
  name: string;
  version: string;
  description?: string;
  inputs: Array<{ name: string; type: 'file' | 'string' | 'number' | 'boolean' }>;
  outputs: Array<{ name: string; type: 'string' | 'number' | 'boolean' }>;
  permissions?: Record<string, unknown>;
  pricing?: { model: 'per_run'; amount_usd: number };
  resale?: { allowed: boolean; min_price_usd: number };
  dependencies?: Array<{ part: string; version: string; split_pct: number }>;
}

export interface ReceiptStepSummary {
  name: string;
  version?: string;
  durationMs?: number;
  summary?: string;
}

export interface ReceiptJsonV1 {
  schema: 'ac.receipt.v1';
  run_id: string;
  helper: { id: string; version: string };
  tenant_id: string;
  surface: 'slack' | 'hosted' | 'embed' | 'api';
  timestamps: { start: string; end: string };
  inputs: Record<string, unknown>;
  steps: ReceiptStepSummary[];
  result: Record<string, unknown>;
  costs: { run_minor: MinorCurrency; currency: 'USD' };
}


