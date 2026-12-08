import type { Platform } from './platform';
import type { Workspace } from './workspace';

export interface Env {
  WORKSPACE: DurableObjectNamespace<Workspace>;
  /** One object for the whole instance: payment index and payment-provider setup. */
  PLATFORM: DurableObjectNamespace<Platform>;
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

  // ── Models Temir sells (secrets). Without a key those models show as unavailable. ──
  /** OpenRouter API key: the text models. */
  OPENROUTER_API_KEY?: string;
  /** fal API key: the image and video models. */
  FAL_KEY?: string;
  /** Dodo Payments API key (dodo_live_… or dodo_test_…): credit top-ups. */
  DODO_API_KEY?: string;
  /** Signing secret of the Dodo webhook endpoint (whsec_…). */
  DODO_WEBHOOK_SECRET?: string;
  /** OpenRouter management key: lets the hourly check read the account balance. Optional. */
  OPENROUTER_MANAGEMENT_KEY?: string;
  /** fal key with the BILLING permission, when FAL_KEY cannot read the balance. Optional. */
  FAL_BILLING_KEY?: string;
  /** Where the operator's alerts are posted: an ntfy, Slack, Discord or Telegram URL. Optional. */
  ALERT_WEBHOOK_URL?: string;
  /** The operator's address for alert email, verified in Cloudflare Email Routing. Optional. */
  ALERT_EMAIL_TO?: string;
  /** Sender of alert email, on a domain onboarded to Email Sending. Default alerts@alerts.<PUBLIC_URL host>. */
  ALERT_EMAIL_FROM?: string;
  /** Cloudflare Email Sending, for alert email. */
  EMAIL?: SendEmail;

  // ── Overrides, for tests and self-hosting. ──
  OPENROUTER_BASE_URL?: string;
  FAL_RUN_URL?: string;
  FAL_QUEUE_URL?: string;
  FAL_API_URL?: string;
  DODO_BASE_URL?: string;
  /** Milliseconds before a call whose client left is charged its hold (tests only). */
  HANGUP_GRACE_MS?: string;
  /** "true" allows the operator API with the development master key (tests only). */
  ALLOW_DEV_OPS?: string;
}
