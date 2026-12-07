import type { Workspace } from './workspace';

export interface Env {
  WORKSPACE: DurableObjectNamespace<Workspace>;
  ASSETS?: Fetcher;
  /** Ed25519 private key as a JWK JSON string. `pnpm keys` makes one. */
  TEMIR_SIGNING_KEY?: string;
  /** 32 random bytes, base64url. Encrypts provider credentials at rest. */
  TEMIR_MASTER_KEY?: string;
  /** Public base URL, used as the receipt issuer. Defaults to the request origin. */
  PUBLIC_URL?: string;
  /** Set to "false" to stop anyone from creating a workspace. */
  ALLOW_SIGNUP?: string;
  /** Workspaces created per IP address. Optional: without the binding there is no limit. */
  SIGNUP_LIMIT?: RateLimit;
  /** Requests per workspace, so a flood cannot pile up on one Durable Object. Optional. */
  WORKSPACE_LIMIT?: RateLimit;
  /** Which Worker version is serving: its id, and the commit it was deployed from as the tag. */
  VERSION?: WorkerVersionMetadata;
}
