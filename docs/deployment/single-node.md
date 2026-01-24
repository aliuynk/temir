# Deployment: Production (Single Node K3s + GitHub Actions)

**Status**: Active  
**Owner**: Platform / Infrastructure

---

## Overview

Deploy Temir on a **single node** (current recommendation: Hetzner **CPX42**, 8 vCPU, 32GB RAM, x86_64) with **K3s orchestrating all workloads**. This is the recommended MVP deployment for cost efficiency with a clean path to scale.

### Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Single Node Server (K3s)                             │
│                                                                         │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │              temir-production namespace                            │  │
│  │   API │ Web │ Temporal Worker │ HTTP-Proxy │ Slack-Proxy │ MCP   │  │
│  └───────────────────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │              temir-runners namespace                               │  │
│  │   [Job 1] [Job 2] [Job 3] ... (L2/L3 Runners)                    │  │
│  └───────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
        │                    │                    │
        ▼                    ▼                    ▼
   Supabase Pro        Temporal Cloud       Upstash Redis
```

### Managed Dependencies

- **Supabase Pro**: Postgres (control + ledger databases)
- **Temporal Cloud**: Workflow orchestration
- **Upstash Redis**: Live updates (SSE/pub-sub)

---

## 1) Provision Server (Hetzner)

Recommended baseline for first production:

- Server type: **CPX42** (x86_64, 8 vCPU, 32GB RAM)
- OS image: **Ubuntu 24.04 LTS**
- Volumes: **none** (Temir uses managed Postgres/Redis/Temporal)
- Placement group: **Spread** (optional, future-proof for multi-node)
- Labels (optional): `project=temir`, `env=production`

Private network (optional, recommended for future multi-node):

- Create a network like `10.10.0.0/16` and attach the server.
- Avoid `10.42.0.0/16` and `10.43.0.0/16` (K3s defaults for Pod/Service CIDRs).

If you prefer CLI:

```bash
# Via Hetzner Cloud Console or CLI
hcloud server create \
  --name temir-mvp \
  --type cpx42 \
  --image ubuntu-24.04 \
  --location fsn1 \
  --ssh-key your-key
```

### Firewall (Hetzner Cloud Firewall)

Inbound allow:

- TCP `22` (SSH)
- TCP `80` (HTTP)
- TCP `443` (HTTPS)

Inbound deny: everything else.

Do **not** expose the Kubernetes API (`6443/tcp`) publicly. This guide uses:

- a GitHub Actions self-hosted runner on the node for CD
- server-local `kubectl` access via a user kubeconfig (no public `6443`)

---

## 2) Bootstrap the OS (security baseline)

SSH as `root` for initial provisioning, then create a non-root admin user for day-to-day ops:

```bash
apt-get update && apt-get -y upgrade

adduser temir
usermod -aG sudo temir

mkdir -p /home/temir/.ssh
cp /root/.ssh/authorized_keys /home/temir/.ssh/
chown -R temir:temir /home/temir/.ssh
chmod 700 /home/temir/.ssh
chmod 600 /home/temir/.ssh/authorized_keys
```

Harden SSH (recommended):

- Ensure `PasswordAuthentication no`
- Ensure `PermitRootLogin no`
- Restart SSH: `sudo systemctl restart ssh`

Optional but recommended security baseline:

```bash
sudo apt-get install -y unattended-upgrades fail2ban
sudo systemctl enable --now unattended-upgrades fail2ban
```

From this point on:

```bash
ssh temir@<server-ip>
```

---

## 3) Install K3s (server-only)

SSH into the server and install K3s (disable Traefik, we use ingress-nginx):

```bash
curl -sfL https://get.k3s.io | INSTALL_K3S_EXEC="server --disable traefik" sh -
```

Verify:

```bash
sudo k3s kubectl get nodes
```

Create a kubeconfig for your server user (so you can run `kubectl`/`helm` without root):

```bash
mkdir -p "$HOME/.kube"
sudo cp /etc/rancher/k3s/k3s.yaml "$HOME/.kube/config"
sudo chown -R "$USER":"$USER" "$HOME/.kube"
chmod 600 "$HOME/.kube/config"
```

Test:

```bash
export KUBECONFIG="$HOME/.kube/config"
kubectl get nodes
```

---

## 4) Install Cluster Add-ons (server-only)

Install Helm 4 on the server (recommended, official method):

```bash
curl -fsSL -o get_helm.sh https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-4
chmod 700 get_helm.sh
./get_helm.sh
```

Best practice: download the script, read it, then run it (avoid `curl | bash`).

Verify:

```bash
helm version
```

### Ingress-Nginx

```bash
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo update
kubectl create namespace ingress-nginx
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  -n ingress-nginx \
  --set controller.service.type=LoadBalancer
```

### cert-manager (Let's Encrypt TLS)

```bash
helm repo add jetstack https://charts.jetstack.io
helm repo update
kubectl create namespace cert-manager
helm upgrade --install cert-manager jetstack/cert-manager \
  -n cert-manager \
  --set crds.enabled=true
```

### ClusterIssuer for Let's Encrypt

```bash
kubectl apply -f - <<EOF
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-prod
spec:
  acme:
    server: https://acme-v02.api.letsencrypt.org/directory
    email: admin@temir.ai
    privateKeySecretRef:
      name: letsencrypt-prod
    solvers:
    - http01:
        ingress:
          class: nginx
EOF
```

---

## 5) Configure DNS

You must create DNS records at your **domain registrar / DNS provider** (e.g. Cloudflare, Namecheap, GoDaddy).

### Required records (production)

Create **A records** pointing to your server’s public IPv4:

- `api.temir.ai` → `<server-public-ip>`
- `console.temir.ai` → `<server-public-ip>`

If you have IPv6 on the server, also create **AAAA records** (optional but recommended):

- `api.temir.ai` → `<server-public-ipv6>`
- `console.temir.ai` → `<server-public-ipv6>`

### Apex / root domain (`temir.ai`)

Temir’s web app serves the **marketplace on the root path** and the **console under `/console`**.
We expose them on separate hosts for clarity:

- `temir.ai` and `www.temir.ai` → Marketplace (web service)
- `console.temir.ai` → Console (same web service, `/console` routes)

Create DNS records accordingly:

- `temir.ai` → `<server-public-ip>` (A record)
- `www.temir.ai` → `temir.ai` (CNAME) or the same server IP (A record)
- `console.temir.ai` → `<server-public-ip>` (A record)

### Verify DNS

From any machine:

```bash
dig +short api.temir.ai
dig +short console.temir.ai
dig +short temir.ai
```

Only proceed once DNS resolves to your server IP.

---

## 6) GitHub Actions CD (recommended)

Temir is designed to deploy via GitHub Actions:

- Builds/pushes images to GHCR (`ghcr.io`)
- Runs Flyway migrations against managed Postgres
- Deploys Helm to your K3s cluster

Production deployments use a **self-hosted runner on the cluster node** so you don’t need to expose the Kubernetes API publicly or store kubeconfig in GitHub.

### 6.1 GitHub Environments

Create a GitHub Environment named `production`:

- Repo → **Settings** → **Environments** → **New environment**

Add **Environment variables** (non-secret):

- `NEXT_PUBLIC_API_BASE_URL` = `https://api.temir.ai`
- `NEXT_PUBLIC_ROOT_DOMAIN` = `temir.ai`
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` = `pk_live_...`
- `NEXT_PUBLIC_SENTRY_DSN` = `...` (optional)
- `API_URL` = `https://api.temir.ai` (used for post-deploy health checks)
- `WEB_URL` = `https://console.temir.ai` (used for post-deploy health checks)

Add **Environment secrets**:

- `CONTROL_DB_URL` (Supabase Postgres connection string; include `?sslmode=require`)
- `LEDGER_DB_URL` (Supabase Postgres connection string; include `?sslmode=require`)
- `SLACK_WEBHOOK_URL` (optional)

Optional (recommended): configure protection rules for `production` (required reviewers).

> [!NOTE]
> Supabase connection strings look like:
> `postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres?sslmode=require`
> (URL-encode the password if it contains special characters like `@`, `:`, `/`, `#`).
>
> The GitHub Actions workflow runs **production migrations** on the **self-hosted runner** (your K3s node) so you’re not dependent on
> GitHub-hosted runner IP ranges. If you enabled Supabase **Network Restrictions**, allowlist your server’s public IPv4 (and IPv6 if used).

### 6.2 Self-hosted runner (production)

The workflow `.github/workflows/deploy.yml` deploys `production` using a self-hosted runner labeled `temir-k3s`.

1. Create a dedicated runner user:

```bash
sudo adduser --disabled-password --gecos "" gha-runner
```

2. Install + configure the runner (as the `gha-runner` user, not root):

```bash
sudo -iu gha-runner
mkdir -p ~/actions-runner && cd ~/actions-runner
```

Then in GitHub:

- Repo → **Settings** → **Actions** → **Runners** → **New self-hosted runner**
- Choose **Linux** / **x64**
- Follow the exact commands GitHub provides (they include a short-lived registration token)
- Add the label `temir-k3s` during runner configuration

When done, exit back to your admin user:

```bash
exit
```

3. Configure kubectl for the runner user (local-only kubeconfig). Run this as your admin user (`temir`) because `gha-runner` intentionally has no `sudo`:

```bash
sudo mkdir -p /home/gha-runner/.kube
sudo cp /etc/rancher/k3s/k3s.yaml /home/gha-runner/.kube/config
sudo chown -R gha-runner:gha-runner /home/gha-runner/.kube
sudo chmod 600 /home/gha-runner/.kube/config
```

4. Start the runner as a service (recommended, survives SSH disconnects + reboots):

```bash
sudo -i
cd /home/gha-runner/actions-runner

# NOTE: `svc.sh` may default the service user to the sudo-invoking user.
# We want the service to run as `gha-runner` for isolation.
./svc.sh install || true
./svc.sh start || true
exit
```

Verify the service is running **as `gha-runner`**:

```bash
sudo systemctl list-units --type=service | grep actions.runner
sudo systemctl cat actions.runner.<owner>-<repo>.<runner-name>.service | grep -E "^(User|WorkingDirectory|ExecStart)="
```

If you see `Permission denied` trying to `cd /home/gha-runner` as `temir`, that’s expected: the runner user’s home is private. Use `sudo -iu gha-runner` (to become the runner user) or `sudo -i` (to become root).

If the service fails with `status=200/CHDIR` / `Permission denied`, it’s almost always because the systemd unit is trying to run the runner as the wrong user (e.g. `temir`). Fix it by forcing `User=gha-runner`:

```bash
sudo -i
service="actions.runner.<owner>-<repo>.<runner-name>.service"

mkdir -p "/etc/systemd/system/${service}.d"
cat >"/etc/systemd/system/${service}.d/override.conf" <<'EOF'
[Service]
User=gha-runner
Group=gha-runner
WorkingDirectory=/home/gha-runner/actions-runner
EOF

chown -R gha-runner:gha-runner /home/gha-runner/actions-runner
systemctl daemon-reload
systemctl restart "$service"
systemctl status "$service" -l --no-pager
exit
```

> [!NOTE]
> Staging is optional. If you create a separate staging cluster, `deploy-staging` can run on GitHub-hosted runners using a `KUBECONFIG` environment secret (base64).

---

## 7) Create Kubernetes Secrets

Temir’s Helm chart expects these secret names (see `infra/helm/values.yaml`):

- `temir-database-secrets`
- `temir-api-secrets`
- `temir-external-secrets`
- `temir-web-secrets`
- `temir-temporal-worker-secrets`
- `temir-proxy-secrets`
- `temir-mcp-gateway-secrets` (can be empty)

Recommended: apply secrets from env-files (repeatable, scriptable) using:

- `scripts/deploy/apply-k8s-secrets.sh`

This assumes you have `kubectl` access on the server (see the K3s section).

### 7.0 Get the repo on the server (required to run scripts)

You need a working copy of the repository on the server to run `scripts/deploy/*`.

As your admin user (`temir`):

```bash
cd ~
git clone https://github.com/Kayrakan/temir.git
cd temir
```

### 7.1 Generate signing keys (required for production)

```bash
mkdir -p "$HOME/.temir/secrets/production"

openssl genpkey -algorithm ED25519 -out "$HOME/.temir/secrets/production/run-token-private.pem"
openssl genpkey -algorithm ED25519 -out "$HOME/.temir/secrets/production/receipt-signing-private.pem"
chmod 600 "$HOME/.temir/secrets/production/"*.pem
```

### 7.2 Create secret definition files

Create files like:

- `$HOME/.temir/secrets/production/temir-api-secrets.env`
- `$HOME/.temir/secrets/production/temir-api-secrets.files`
- `$HOME/.temir/secrets/production/temir-database-secrets.env`
- ...

Example: `$HOME/.temir/secrets/production/temir-api-secrets.files`

```text
RUN_TOKEN_PRIVATE_KEY=run-token-private.pem
RECEIPT_SIGNING_PRIVATE_KEY=receipt-signing-private.pem
```

Minimum required keys for **production** (Temir will refuse to start without them):

- `RUN_TOKEN_PRIVATE_KEY` (file-backed)
- `RECEIPT_SIGNING_PRIVATE_KEY` (file-backed, recommended; will fall back to run-token key if omitted)
- `INTEGRATION_KEY_PEPPER` (must not be `dev-integration-key-pepper`)

Use `env.production.example` and `docs/environment-configuration.md` to build the `.env` files with the required keys.

### 7.2.1 Temporal Cloud (required)

Temporal Cloud will give you values like:

- `TEMPORAL_ADDRESS`
- `TEMPORAL_NAMESPACE`
- `TEMPORAL_API_KEY`

Temir needs `TEMPORAL_ADDRESS` and `TEMPORAL_API_KEY` at runtime (API + temporal-worker). Put them in:

- `$HOME/.temir/secrets/production/temir-temporal-worker-secrets.env`

Example:

```text
TEMPORAL_ADDRESS=<namespace>.<account>.tmprl.cloud:7233
TEMPORAL_API_KEY=<temporal-cloud-api-key>
```

Non-secret settings are kept in Helm values (`infra/helm/values-production.yaml`):

- `configMap.data.TEMPORAL_NAMESPACE` must match your Temporal Cloud namespace (recommended: `production`)
- `configMap.data.TEMPORAL_TASK_QUEUE` must match your worker queue (recommended: `runs.production`)

> [!NOTE]
> Temporal Cloud onboarding also suggests running a sample client/worker (`npm run client`, etc). That is for their tutorial
> project and is not required for Temir. Temir’s `temporal-worker` Deployment is the worker.

### 7.3 Apply secrets to the cluster

```bash
./scripts/deploy/apply-k8s-secrets.sh \
  --namespace temir-production \
  --secrets-dir "$HOME/.temir/secrets/production" \
  --skip-missing
```

> [!NOTE]
> `--skip-missing` is recommended because host-agent is disabled by default and you may not define its secret files.

### 7.4 GHCR image pull secret (if your images are private)

If the `ghcr.io/<owner>/temir-*` packages are private, create a pull secret and reference it from `infra/helm/values-production.yaml`.

1. Create a GitHub token with `read:packages` (fine-grained token recommended).

2. Create the Kubernetes secret:

```bash
kubectl -n temir-production create secret docker-registry ghcr-pull-secret \
  --docker-server=ghcr.io \
  --docker-username=<github-username> \
  --docker-password=<github-token>
```

3. In `infra/helm/values-production.yaml`, set:

```yaml
global:
  imagePullSecrets:
    - name: ghcr-pull-secret
```

---

## 8) Deploy to production (GitHub Actions)

The recommended flow is to deploy via GitHub Actions:

- GitHub → **Actions** → **Deploy** → **Run workflow**
- Select `environment: production`
- Run

This runs:

- Image build + push (GHCR)
- DB migrations (Flyway)
- Helm deploy to `temir-production`

### 8.1 Verify

```bash
kubectl get pods -n temir-production
kubectl get pods -n temir-runners
kubectl get ingress -n temir-production
```

### 8.2 Break-glass manual Helm deploy (optional)

If you need to deploy without GitHub Actions (debugging or emergency), you can run Helm manually.
Use the same image tag GitHub built (the commit SHA) and the registry owner of your repo:

```bash
helm upgrade --install temir-platform ./infra/helm \
  --namespace temir-production \
  --create-namespace \
  --values ./infra/helm/values-production.yaml \
  --set global.imageTag=<git-sha> \
  --set global.imageRegistry=ghcr.io/<github-owner> \
  --wait \
  --timeout 10m \
  --atomic
```

---

## 9) NetworkPolicy Note

> [!NOTE]
> NetworkPolicy enforcement depends on your CNI/policy controller. Default K3s + Flannel does **not** enforce NetworkPolicies. If you choose not to install a policy-capable CNI (e.g., Cilium/Calico), the policies are harmless but you lose isolation. For troubleshooting only, you can set `networkPolicies.enabled=false` in `values-production.yaml`.

---

## 10) Scaling Path

### Phase 2: Add Runner Node (2-node)

When runner load increases:

1. Create a CPX32 and join it to the cluster
2. Label and taint for runners:
   ```bash
   kubectl label node runner-1 temir.nodepool=runners
   kubectl taint node runner-1 temir.nodepool=runners:NoSchedule
   ```
3. Label the system node:
   ```bash
   kubectl label node <system-node-name> temir.nodepool=system
   ```
4. Update `infra/helm/values-production.yaml` to pin workloads:
   ```yaml
   api:
     nodeSelector:
       temir.nodepool: system
   web:
     nodeSelector:
       temir.nodepool: system
   temporalWorker:
     nodeSelector:
       temir.nodepool: system
   slackProxy:
     nodeSelector:
       temir.nodepool: system
   httpProxy:
     nodeSelector:
       temir.nodepool: system
   mcpGateway:
     nodeSelector:
       temir.nodepool: system
   runners:
     nodeSelector:
       temir.nodepool: runners
     tolerations:
       - key: temir.nodepool
         value: runners
         effect: NoSchedule
   ```
   Reference: `docs/deployment/values-production.two-node.yaml`
5. Redeploy

### Phase 3: HA Control Plane (3+ nodes)

1. Add control plane nodes with embedded etcd
2. Add Hetzner Load Balancer
3. Increase replicas (API: 2, Web: 2, Worker: 2)
4. Configure PodDisruptionBudgets

---

## Cost Estimate (MVP)

| Resource       | Monthly         |
| -------------- | --------------- |
| Hetzner CPX42  | ~€35            |
| Supabase Pro   | ~$25            |
| Temporal Cloud | ~$25            |
| Upstash Redis  | ~$10            |
| **Total**      | **~€95–110/mo** |

---

## Troubleshooting

### Pods not starting

```bash
kubectl describe pod <pod-name> -n temir-production
kubectl logs <pod-name> -n temir-production
```

### Ingress not working

```bash
kubectl get ingress -n temir-production
kubectl logs -n ingress-nginx -l app.kubernetes.io/name=ingress-nginx
```

### Certificate issues

```bash
kubectl get certificate -n temir-production
kubectl describe certificate -n temir-production
```

---

## Related Documentation

- [2-Node Production Deployment](./hetzner-k3s-two-node.md)
- [GitHub Actions CD](./github-actions.md)
- [Infrastructure Overview](../infra/README.md)
- [Environment Configuration](../environment-configuration.md)
