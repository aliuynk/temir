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

## 5. Temir models and card top-ups

They ship switched off: models show **Soon** and card payments stay off until their keys exist. Add each as a Worker secret in Cloudflare (Workers & Pages → temir → Settings → Variables and Secrets, type **Secret**), so the key never passes through a chat, a file or GitHub:

- `OPENROUTER_API_KEY` switches on the text models, `FAL_KEY` the image and video models.
- `DODO_API_KEY` switches on card top-ups. Temir registers its own webhook at Dodo and keeps the signing secret, so there is nothing else to set. Start with the test key (`dodo_test_…`) and pay with Dodo's test card, then replace it with the live key.

Secrets take effect at once; no deploy is needed. `pnpm ops status` shows what is on. Read [models.md](models.md) first: OpenRouter and fal need to agree in writing before their models are resold.

## Deploys from GitHub

Every push to `main` that passes CI deploys itself. The **Deploy** workflow runs `pnpm deploy:temir-ai`, tags the new Worker version with the commit, then waits until https://temir.ai/api/health reports that tag with the production keys in use. A run can also be started by hand from the Actions tab. Actions minutes are free for public repositories.

It needs two repository secrets. Without them the workflow skips the deploy with a notice instead of failing.

- `CLOUDFLARE_ACCOUNT_ID`: shown on the account's Workers overview page.
- `CLOUDFLARE_API_TOKEN`: an **account** API token on the Temir account, so it cannot reach any other account. [This link](https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_routes%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22zone%22%2C%22type%22%3A%22read%22%7D%2C%7B%22key%22%3A%22dns%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D&name=temir%20GitHub%20deploy) opens the form with the permissions filled in: Workers Scripts edit, Account Settings read, and on the `temir.ai` zone Workers Routes edit, Zone read and DNS edit (Cloudflare needs the last two to keep `temir.ai` attached as a custom domain). Pick the Temir account if asked, then create the token.

Store the token straight into GitHub, never in chat or a file: `gh secret set CLOUDFLARE_API_TOKEN --repo aliuynk/temir` asks for it without echoing it.

To roll back, open Workers & Pages → temir → Deployments in Cloudflare and deploy an earlier version, or revert the commit on `main`.

## Self-hosting elsewhere

`pnpm run deploy` deploys to a `workers.dev` address with no custom domain. To use your own domain, run `wrangler deploy --domain your.domain --var PUBLIC_URL:https://your.domain` from `apps/edge`.
