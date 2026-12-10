/**
 * Whether this site offers Temir models: model access sold from prepaid credit (docs/models.md).
 *
 * Off on temir.ai until the upstreams (OpenRouter, fal) have given written permission to resell
 * their APIs; their terms forbid it without one, and so does the payment provider. While it is
 * off, nothing on the public site or in the dashboard offers models or credit, and the demo
 * shows only providers a workspace brings itself. The API refuses model calls and live credit
 * top-ups on its own while no upstream key is set (apps/edge/src/payments.ts, creditOnSale).
 *
 * Turning it on also means updating the Terms of Service and Refund Policy (pages/legal.tsx),
 * which say Temir does not resell model access, and telling the payment provider first.
 */
export const MODEL_SALES = false;
