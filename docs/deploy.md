# Deploying temir.ai

Everything runs on one Cloudflare account: DNS for `temir.ai`, the Worker, its Durable Objects and the static dashboard. Nothing else needs to be set up or paid for.

## 1. Put temir.ai on Cloudflare

1. In the Cloudflare dashboard, add `temir.ai` as a site on the Free plan.
2. At the current registrar, replace the nameservers with the two Cloudflare gives you. The zone shows **Active** once the change has spread, usually within a few hours.
3. Cloudflare copies the existing DNS records. Keep the mail records (MX, and TXT for SPF/DKIM) if anyone uses an `@temir.ai` address. Delete old A, AAAA or CNAME records for `temir.ai` and `www.temir.ai`: the old servers are gone, and Cloudflare cannot attach a Worker to a hostname that still has a CNAME.

Moving the registration itself to Cloudflare Registrar is optional and can come later. It needs the zone to be active first, and the domain must not have been registered or transferred in the last 60 days. Cloudflare charges the registry's price with no markup.

## 2. Create the production keys (once)

```bash
pnpm install
cd apps/edge && npx wrangler login && cd ../..
pnpm keys
```

`pnpm keys` prints a signing key, a master key and the two `wrangler secret put` commands to store them in Cloudflare. Run those commands, then save both keys in a password manager. The signing key is the identity behind every receipt; the master key encrypts provider API keys stored in workspaces. Neither belongs in the repository or in GitHub.

## 3. Deploy

```bash
pnpm deploy:temir-ai
```

This builds the dashboard and deploys the Worker with `temir.ai` as a custom domain. Cloudflare creates the DNS record and the certificate. It also sets `PUBLIC_URL` to `https://temir.ai`, the issuer named in every receipt.

Check https://temir.ai/api/health afterwards. It should show `"issuer": "https://temir.ai"`, `"dev_signing_key": false` and `"dev_master_key": false`.

## 4. Before the first paying customer

- **Move to Workers Paid** ($5 a month). On the Free plan, going over a daily limit stops calls until 00:00 UTC. See [costs.md](costs.md).
- **Turn on a usage notification** in Cloudflare (Notifications, usage-based billing) so a traffic spike cannot surprise you.
- **Optionally add one WAF rate limiting rule** (included in the Free plan) on `POST /api/workspaces` by IP address. The Worker already limits sign-ups per location; this makes the limit global.

## Later deploys from GitHub

The **Deploy** workflow in the Actions tab runs the type checks and tests, then `pnpm deploy:temir-ai`. It runs only when started by hand. It needs two repository secrets:

- `CLOUDFLARE_ACCOUNT_ID`: shown on the account's Workers overview page.
- `CLOUDFLARE_API_TOKEN`: create it from the "Edit Cloudflare Workers" template and include the `temir.ai` zone. If the deploy reports that it cannot attach the domain, add the Zone, DNS, Edit permission for `temir.ai` to the token.

## Self-hosting elsewhere

`pnpm run deploy` deploys to a `workers.dev` address with no custom domain. To use your own domain, run `wrangler deploy --domain your.domain --var PUBLIC_URL:https://your.domain` from `apps/edge`.
