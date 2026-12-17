export const RECEIPT_VERSION = 'temir.receipt/2' as const;
export const CHECKPOINT_VERSION = 'temir.checkpoint/1' as const;

/** All money is integer micro-dollars: 1 USD = 1_000_000. */
export type UsdMicros = number;

/** `generation` is an image or video made by a model Temir sells on its own account. */
export type ActionKind = 'llm' | 'tool' | 'http' | 'generation';
export type Decision = 'allow' | 'deny';

export type DenyReason =
  | 'budget_exceeded'
  | 'call_cap_exceeded'
  | 'route_not_allowed'
  | 'tool_not_allowed'
  | 'agent_paused'
  | 'unknown_route'
  /** The workspace's prepaid credit would not cover the call (Temir-sold models only). */
  | 'insufficient_credit'
  /** The agent's policy does not list this model. */
  | 'model_not_allowed'
  /** The agent has a hard limit and Temir has no price for the model it asked for. */
  | 'unpriced_model';

export interface ReceiptAction {
  kind: ActionKind;
  /** Temir provider route the call went to, e.g. "openai" or "github". */
  route: string;
  method: string;
  /** Upstream path, or the MCP method for tool calls. */
  target: string;
  model?: string;
  tool?: string;
}

export interface ReceiptAttempt {
  route: string;
  status: number;
  ms: number;
  error?: string;
}

export interface ReceiptOutcome {
  status: number;
  ok: boolean;
  latency_ms: number;
  attempts: ReceiptAttempt[];
  /** True when a fallback route served the call. */
  failover: boolean;
  /** True when the upstream response was a stream. */
  streamed?: boolean;
}

export interface ReceiptUsage {
  /** Input tokens billed at the full input price. */
  input_tokens?: number;
  output_tokens?: number;
  /** Input tokens read from the provider's prompt cache. */
  cached_input_tokens?: number;
  /** Input tokens written to the provider's prompt cache. */
  cache_write_input_tokens?: number;
  /** For priced-per-unit generations: how many units were produced. */
  units?: number;
  /** What one unit is: an image, or a second of video. */
  unit?: 'image' | 'second';
}

export interface ReceiptCost {
  usd_micros: UsdMicros;
  /**
   * How the cost was computed. "unpriced" means Temir had no price for this model; "units"
   * means a published price per image or per second of video.
   */
  basis: 'tokens' | 'per_call' | 'none' | 'unpriced' | 'units';
}

export interface ReceiptBudget {
  scope: 'day' | 'month';
  /** null when the agent has no limit for this scope. */
  limit_usd_micros: UsdMicros | null;
  spent_before: UsdMicros;
  spent_after: UsdMicros;
}

export interface ReceiptPayload {
  v: typeof RECEIPT_VERSION;
  id: string;
  /** Base URL of the Temir instance that issued the receipt. Keys live at {iss}/.well-known/temir-keys.json */
  iss: string;
  /** Workspace id. Every receipt of a workspace is on one hash chain. */
  ws: string;
  /** Position on the workspace chain, from 1. */
  seq: number;
  /** "sha256:<hex>" of the previous signed receipt on the chain, or null for the first. */
  prev: string | null;
  issued_at: string;
  agent: { id: string; name: string };
  action: ReceiptAction;
  decision: Decision;
  reason?: DenyReason;
  outcome?: ReceiptOutcome;
  usage?: ReceiptUsage;
  cost: ReceiptCost;
  budget: ReceiptBudget[];
  digests: {
    /** sha256 of the request body the agent sent. Temir keeps the hash, never the body. */
    request?: string;
    /** sha256 of the response body the agent received. */
    response?: string;
    /** sha256 of the agent's policy at decision time. */
    policy: string;
  };
}

export interface ReceiptSignature {
  alg: 'Ed25519';
  kid: string;
  /** base64url Ed25519 signature over JCS(payload). */
  sig: string;
}

export interface SignedReceipt {
  payload: ReceiptPayload;
  signature: ReceiptSignature;
}

/** A signed statement of a chain's head, so a verifier can detect truncation. */
export interface CheckpointPayload {
  v: typeof CHECKPOINT_VERSION;
  iss: string;
  ws: string;
  seq: number;
  head: string | null;
  issued_at: string;
  totals: { calls: number; denied: number; usd_micros: UsdMicros };
}

export interface SignedCheckpoint {
  payload: CheckpointPayload;
  signature: ReceiptSignature;
}

export interface Ed25519PublicJwk {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  kid?: string;
  alg?: 'EdDSA' | 'Ed25519';
  use?: 'sig';
}

export interface Ed25519PrivateJwk extends Ed25519PublicJwk {
  d: string;
}

export interface Jwks {
  keys: Ed25519PublicJwk[];
}
