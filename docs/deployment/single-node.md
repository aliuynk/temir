# Deployment Handbook: Production (Single Node K3s + GitHub Actions)

This document is a **hands-on handbook** for deploying, operating, observing, and debugging Temir on a **single-node K3s cluster** using our **GitHub Actions CD pipeline**.

It is intentionally detailed and “teaching-first”: the goal is that you can run production deploys and debug issues **without guesswork**.

> [!IMPORTANT]
> This handbook describes the **current deployment path** used by `.github/workflows/deploy.yml` and `infra/helm`.
> If you follow this doc, you should be able to reproduce the same behavior you see in CI.

---

## Table of Contents

- [0) Quick start (TL;DR)](#0-quick-start-tldr)
- [1) Architecture (what runs where)](#1-architecture-what-runs-where)
- [2) The deployment lifecycle (what happens when you click Deploy)](#2-the-deployment-lifecycle-what-happens-when-you-click-deploy)
- [3) One-time server provisioning (Hetzner + Ubuntu)](#3-one-time-server-provisioning-hetzner--ubuntu)
- [4) Install K3s (single node)](#4-install-k3s-single-node)
- [5) Install cluster add-ons (ingress-nginx, cert-manager, metrics-server)](#5-install-cluster-add-ons-ingress-nginx-cert-manager-metrics-server)
- [6) DNS for production (A records first)](#6-dns-for-production-a-records-first)
- [7) GitHub Actions CD (environments + self-hosted runner)](#7-github-actions-cd-environments--self-hosted-runner)
- [8) Kubernetes secrets (runtime config)](#8-kubernetes-secrets-runtime-config)
- [9) Supabase Postgres: connectivity + TLS (pooler + CA)](#9-supabase-postgres-connectivity--tls-pooler--ca)
- [10) Deploying (normal + break-glass)](#10-deploying-normal--break-glass)
- [11) Operations cheat-sheet (observe + debug)](#11-operations-cheat-sheet-observe--debug)
- [12) Common failures and exactly how to debug them](#12-common-failures-and-exactly-how-to-debug-them)
- [13) Scaling beyond one node (runner node first)](#13-scaling-beyond-one-node-runner-node-first)
- [14) Appendix (glossary + repo map)](#14-appendix-glossary--repo-map)

---

## 0) Quick start (TL;DR)

This is the fastest path to a first successful production deploy. Follow it **in order**.

### 0.1 One-time prerequisites (server)

On the production server:

1. Install K3s (single node, Traefik disabled):

```bash
curl -sfL https://get.k3s.io | INSTALL_K3S_EXEC="server --disable traefik" sh -
sudo k3s kubectl get nodes
```

2. Install Helm (match CI), install ingress-nginx, install cert-manager:

```bash
curl -fsSL -o get_helm.sh https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3
chmod 700 get_helm.sh
./get_helm.sh --version v3.14.0

helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo add jetstack https://charts.jetstack.io
helm repo update

kubectl create namespace ingress-nginx
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx -n ingress-nginx --set controller.service.type=LoadBalancer

kubectl create namespace cert-manager
helm upgrade --install cert-manager jetstack/cert-manager -n cert-manager --set crds.enabled=true
```

3. Create a ClusterIssuer for Let’s Encrypt:

```bash
kubectl apply -f - <<'EOF'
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

4. DNS: create A records for `api.temir.ai`, `temir.ai`, `www.temir.ai`, `console.temir.ai` → your server IPv4.

5. Install the GitHub Actions self-hosted runner on this node (label: `temir-k3s`) and give it kubeconfig at `$HOME/.kube/config`.

6. Create namespaces (if you are not relying on the workflow’s namespace bootstrap):

```bash
kubectl create namespace temir-production --dry-run=client -o yaml | kubectl apply -f -
kubectl create namespace temir-runners --dry-run=client -o yaml | kubectl apply -f -

# Keep in sync with `.github/workflows/deploy.yml` (pod security labels)
kubectl label namespace temir-runners \
  pod-security.kubernetes.io/enforce=restricted \
  pod-security.kubernetes.io/audit=restricted \
  pod-security.kubernetes.io/warn=restricted \
  --overwrite
```

7. Create required Kubernetes secrets in `temir-production`:

- `ghcr-pull-secret` (image pull secret for GHCR)
- `temir-*-secrets` (runtime application config)

See [8) Kubernetes secrets](#8-kubernetes-secrets-runtime-config).

### 0.2 One-time prerequisites (GitHub)

In GitHub → Repo → Settings → Environments → create `production`:

- Add environment variables: `API_URL`, `WEB_URL`, and the `NEXT_PUBLIC_*` vars for the web build.
- Add secrets: `CONTROL_DB_URL`, `LEDGER_DB_URL` (and optionally `SLACK_WEBHOOK_URL`).

See [7) GitHub Actions CD](#7-github-actions-cd-environments--self-hosted-runner).

### 0.3 Deploy

1. Push to `main`.
2. GitHub → Actions → Deploy → **Run workflow** → `production`.

### 0.4 Post-deploy smoke test

From anywhere on the internet (or the server):

```bash
curl -sfS --max-time 10 https://api.temir.ai/health
curl -sfS --max-time 10 https://temir.ai/api/health
```

From the server:

```bash
kubectl -n temir-production get pods -o wide
kubectl -n temir-production get ingress -o wide
kubectl -n temir-production get certificate -o wide
```

If anything fails, jump to [12) Common failures](#12-common-failures-and-exactly-how-to-debug-them) and follow the “symptom → commands → fix” flow.

## 1) Architecture (what runs where)

### 1.1 Namespaces and workloads

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                            Single Node (K3s)                                 │
│                                                                             │
│  ┌────────────────────────── temir-production ───────────────────────────┐  │
│  │  API (NestJS)                                                          │  │
│  │  Web (Next.js)                                                         │  │
│  │  Temporal Worker (Node)                                                 │  │
│  │  HTTP Proxy, Slack Proxy, MCP Gateway                                   │  │
│  │  Ingress + Certificate (cert-manager)                                   │  │
│  │  NetworkPolicy (default-deny + allow rules)                             │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
│  ┌─────────────────────────── temir-runners ─────────────────────────────┐  │
│  │  Kubernetes Jobs spawned by API (runner pods)                           │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
│  ┌──────────────────────────── ingress-nginx ─────────────────────────────┐ │
│  │  Public ingress controller (ports 80/443)                               │ │
│  └────────────────────────────────────────────────────────────────────────┘ │
│                                                                             │
│  ┌──────────────────────────── cert-manager ──────────────────────────────┐ │
│  │  Let’s Encrypt (HTTP-01) certificates                                   │ │
│  └────────────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────────┘
                 │                            │
                 │                            │
                 ▼                            ▼
          Supabase Postgres            Temporal Cloud
       (control + ledger DBs)        (workflow engine)
```

### 1.2 What _must_ exist for a successful deploy

- `temir-production` namespace
- `temir-runners` namespace (and labels; the workflow ensures this)
- Ingress controller (`ingress-nginx`) with a public IP
- cert-manager (for TLS)
- Kubernetes Secrets in `temir-production` (runtime config)
- GitHub Environment variables + secrets (CD config + DB migrations)

---

## 2) The deployment lifecycle (what happens when you click Deploy)

When you trigger **Actions → Deploy → Run workflow**:

1. **Build images**
   - Builds Docker images for: `api`, `web`, `temporal-worker`, `slack-proxy`, `http-proxy`, `mcp-gateway`
   - Pushes to GHCR tagged with the full commit SHA

2. **Run DB migrations**
   - Uses `scripts/ci/flyway-migrate.sh` to run `db/migrations/*` against control + ledger DBs
   - Uses GitHub Environment **secrets** `CONTROL_DB_URL` and `LEDGER_DB_URL`

3. **Deploy with Helm**
   - Renders `infra/helm` with `infra/helm/values-production.yaml`
   - Sets `global.imageTag=<sha>` and `global.imageRegistry=ghcr.io/<owner>`
   - Waits for Deployments to become Ready

4. **Wait for TLS certificate**
   - Waits for cert-manager Certificate to become `Ready=True` (Let’s Encrypt succeeds)

5. **Verify**
   - From GitHub-hosted runners (public internet):
     - `curl https://api.temir.ai/health`
     - `curl https://temir.ai/api/health`

### 2.1 Repo map (what code controls what)

These are the files you should learn first (they explain almost everything you’ll see in logs):

- `.github/workflows/deploy.yml` — the deployment pipeline (build → migrate → helm → verify)
- `infra/helm/` — the Helm chart:
  - `infra/helm/values-production.yaml` — production values (namespaces, domains, imagePullSecrets, quotas)
  - `infra/helm/templates/**` — Kubernetes manifests (Deployments, Ingress, NetworkPolicy, etc.)
- `db/migrations/**` — SQL migrations Flyway runs
- `scripts/ci/flyway-migrate.sh` — Flyway wrapper (parses postgres URLs → JDBC, runs `flyway migrate`)
- `scripts/deploy/apply-k8s-secrets.sh` — creates the Kubernetes secrets expected by the chart
- `env.production.example` — the canonical “what variables exist and why” reference

### 2.2 How images flow into Kubernetes (tagging mental model)

This repo publishes images like:

```text
ghcr.io/<owner-lowercase>/temir-api:<git-sha>
ghcr.io/<owner-lowercase>/temir-web:<git-sha>
...
```

Then Helm deploys with:

- `--set global.imageRegistry=ghcr.io/<owner-lowercase>`
- `--set global.imageTag=<git-sha>`

If you ever see `ImagePullBackOff` with “not found”, it almost always means **the tag in Kubernetes does not exist in GHCR** (build didn’t push, wrong owner casing, wrong repo, wrong commit).

### 2.3 How to “watch” a deploy like an operator

While Actions is running, keep 2 terminals open on the server:

```bash
export NS=temir-production
kubectl -n "$NS" get pods -w
```

```bash
export NS=temir-production
kubectl -n "$NS" get events --sort-by=.lastTimestamp -w
```

This tells you in real time whether you are dealing with:

- image pulls (`ImagePullBackOff`)
- pod spec errors (`CreateContainerConfigError`)
- runtime crashes (`CrashLoopBackOff`)
- readiness/liveness failures (probe errors)
- TLS issuance problems (cert-manager events)

If you understand these 5 steps, you can debug almost everything by asking: **Which step failed and why?**

---

## 3) One-time server provisioning (Hetzner + Ubuntu)

### 3.1 Recommended baseline

- Hetzner: CPX42 (or equivalent), x86_64
- Ubuntu 24.04 LTS
- Expose only:
  - `22/tcp` (SSH)
  - `80/tcp` (HTTP)
  - `443/tcp` (HTTPS)

> [!IMPORTANT]
> Do **not** expose the Kubernetes API (`6443/tcp`) publicly.
> Our production deploys run **from a self-hosted GitHub runner on the node**.

### 3.2 Create a non-root admin user

SSH as `root` once, then:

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

Lock down SSH in `/etc/ssh/sshd_config` (recommended):

- `PasswordAuthentication no`
- `PermitRootLogin no`

Then:

```bash
sudo systemctl restart ssh
```

Optional baseline hardening:

```bash
sudo apt-get install -y unattended-upgrades fail2ban
sudo systemctl enable --now unattended-upgrades fail2ban
```

From now on:

```bash
ssh temir@<server-ip>
```

---

## 4) Install K3s (single node)

### 4.1 Install K3s (disable Traefik)

We use `ingress-nginx` (not Traefik):

```bash
curl -sfL https://get.k3s.io | INSTALL_K3S_EXEC="server --disable traefik" sh -
```

Verify:

```bash
sudo k3s kubectl get nodes
```

### 4.2 Configure kubectl for your user

```bash
mkdir -p "$HOME/.kube"
sudo cp /etc/rancher/k3s/k3s.yaml "$HOME/.kube/config"
sudo chown -R "$USER":"$USER" "$HOME/.kube"
chmod 600 "$HOME/.kube/config"

export KUBECONFIG="$HOME/.kube/config"
kubectl get nodes
```

---

## 5) Install cluster add-ons (ingress-nginx, cert-manager, metrics-server)

### 5.1 Install Helm (match CI)

CI uses Helm `3.14.0` (`.github/workflows/deploy.yml`). Pinning versions reduces “works on my server” drift.

Install Helm 3:

```bash
curl -fsSL -o get_helm.sh https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3
chmod 700 get_helm.sh
./get_helm.sh --version v3.14.0
helm version
```

### 5.2 ingress-nginx

```bash
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo update

kubectl create namespace ingress-nginx

helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  -n ingress-nginx \
  --set controller.service.type=LoadBalancer
```

Confirm it has a public IP:

```bash
kubectl -n ingress-nginx get svc -o wide
```

### 5.3 cert-manager

```bash
helm repo add jetstack https://charts.jetstack.io
helm repo update

kubectl create namespace cert-manager

helm upgrade --install cert-manager jetstack/cert-manager \
  -n cert-manager \
  --set crds.enabled=true
```

Create a production ClusterIssuer (Let’s Encrypt):

```bash
kubectl apply -f - <<'EOF'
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

> [!TIP]
> For first-time setup, consider also creating a **staging** issuer to avoid rate limits while debugging:
>
> - `https://acme-staging-v02.api.letsencrypt.org/directory`

### 5.4 metrics-server (recommended)

If you want HPA to work, install metrics-server:

```bash
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
```

Verify:

```bash
kubectl get apiservices | grep metrics
kubectl top nodes || true
kubectl top pods -n temir-production || true
```

---

## 6) DNS for production (A records first)

### 6.1 Required hostnames

Temir issues a TLS certificate for:

- `api.temir.ai`
- `temir.ai`
- `www.temir.ai`
- `console.temir.ai`

Create **A records** (IPv4) to the server public IPv4:

- `api.temir.ai` → `<server-ipv4>`
- `temir.ai` → `<server-ipv4>`
- `www.temir.ai` → `<server-ipv4>` (or CNAME to `temir.ai`)
- `console.temir.ai` → `<server-ipv4>`

Verify from anywhere:

```bash
dig +short api.temir.ai A
dig +short temir.ai A
dig +short www.temir.ai A
dig +short console.temir.ai A
```

> [!IMPORTANT]
> Add AAAA (IPv6) records only if you are confident your ingress and clients handle IPv6 correctly.
> IPv6 on the node does **not** automatically mean IPv6 egress works from pods.

---

## 7) GitHub Actions CD (environments + self-hosted runner)

### 7.1 Understand the two kinds of config (this matters)

There are _two_ configuration worlds:

1. **GitHub Environment variables/secrets** (used by CI at deploy time)
   - Used for: build-time public values, DB migrations, verify checks

2. **Kubernetes Secrets/ConfigMaps** (used by pods at runtime)
   - Used for: app config, credentials, API keys, signing keys

They are not automatically synced. You manage both.

### 7.2 Create GitHub Environment: `production`

Repo → **Settings** → **Environments** → **New environment** → `production`

Environment variables (non-secret):

- `NEXT_PUBLIC_API_BASE_URL` = `https://api.temir.ai`
- `NEXT_PUBLIC_ROOT_DOMAIN` = `temir.ai`
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` = `pk_live_...`
- `NEXT_PUBLIC_SENTRY_DSN` = (optional)
- `API_URL` = `https://api.temir.ai`
- `WEB_URL` = `https://temir.ai`
- `HELM_VALUES_FILE` = `values-production.yaml` (optional override; defaults to `values-<environment>.yaml`)

Environment secrets (CI-only, used for migrations):

- `CONTROL_DB_URL` (Supabase Postgres URL)
- `LEDGER_DB_URL` (Supabase Postgres URL)
- `SLACK_WEBHOOK_URL` (optional)

> [!NOTE]
> Flyway runs from CI using `scripts/ci/flyway-migrate.sh` and accepts `postgresql://...` URLs.
> For migrations, adding `?sslmode=require` is recommended.

### 7.3 Self-hosted runner (production)

Our workflow deploys production using:

- `runs-on: [self-hosted, temir-k3s]`

Create a runner user:

```bash
sudo adduser --disabled-password --gecos "" gha-runner
```

Install the GitHub runner as that user:

```bash
sudo -iu gha-runner
mkdir -p ~/actions-runner && cd ~/actions-runner
```

Then in GitHub:

- Repo → Settings → Actions → Runners → New self-hosted runner
- Linux / x64
- Run the exact commands GitHub provides
- Add the label `temir-k3s`

Exit back to your admin user:

```bash
exit
```

### 7.4 Give the runner kubectl access (local kubeconfig)

The workflow expects `$HOME/.kube/config` for the runner user:

```bash
sudo mkdir -p /home/gha-runner/.kube
sudo cp /etc/rancher/k3s/k3s.yaml /home/gha-runner/.kube/config
sudo chown -R gha-runner:gha-runner /home/gha-runner/.kube
sudo chmod 600 /home/gha-runner/.kube/config
```

Test as the runner user:

```bash
sudo -iu gha-runner
kubectl get nodes
exit
```

### 7.5 Run the runner as a systemd service

As root:

```bash
sudo -i
cd /home/gha-runner/actions-runner
./svc.sh install
./svc.sh start
exit
```

Confirm:

```bash
sudo systemctl list-units --type=service | grep actions.runner
```

---

## 8) Kubernetes secrets (runtime config)

### 8.1 Image pull secret (GHCR) — required

Your production cluster must be able to pull our images from GitHub Container Registry (GHCR).

**This is not a GitHub Actions secret** — this is a **Kubernetes Secret** created on the cluster.

Requirements:

- `infra/helm/values-production.yaml` references `ghcr-pull-secret` under `global.imagePullSecrets`
- `.github/workflows/deploy.yml` fails the deploy preflight if `ghcr-pull-secret` is missing

Create it in `temir-production`:

1. Create a GitHub token that can pull packages (recommended approach):
   - Use a dedicated “machine user” (or a minimal-permission personal account)
   - Create a PAT with **read access to GHCR packages**
     - Classic PAT: `read:packages` (and sometimes `repo` if packages are private and GitHub requires repo access)
     - Fine-grained PAT: grant access to this repo/org and enable package read

2. Create / update the secret on the cluster:

```bash
kubectl -n temir-production create secret docker-registry ghcr-pull-secret \
  --docker-server=ghcr.io \
  --docker-username='<github-username>' \
  --docker-password='<github-token-with-read-packages>' \
  --dry-run=client -o yaml | kubectl apply -f -
```

Verify:

```bash
kubectl -n temir-production get secret ghcr-pull-secret -o jsonpath='{.type}{"\n"}'
# expected: kubernetes.io/dockerconfigjson
```

> [!TIP]
> Runner jobs in `temir-runners` may also need to pull private images. If you plan to run private “helper images”:
>
> 1. Create the same `ghcr-pull-secret` in `temir-runners`:
>
> ```bash
> kubectl -n temir-runners create secret docker-registry ghcr-pull-secret \
>   --docker-server=ghcr.io \
>   --docker-username='<github-username>' \
>   --docker-password='<github-token-with-read-packages>' \
>   --dry-run=client -o yaml | kubectl apply -f -
> ```
>
> 2. Set `K8S_RUNNER_IMAGE_PULL_SECRETS=ghcr-pull-secret` for the API (so the host-controller includes it in Job specs).
>    The clean way is to add it to `infra/helm/values-production.yaml` under `api.env`.

### 8.2 Application runtime secrets (temir-\*-secrets)

Your Helm chart expects these Secret names in `temir-production`:

- `temir-database-secrets`
- `temir-api-secrets`
- `temir-external-secrets`
- `temir-web-secrets`
- `temir-temporal-worker-secrets`
- `temir-proxy-secrets`
- `temir-mcp-gateway-secrets` (can be empty, but must exist)

Optional (only if enabled):

- `temir-host-agent-secrets` (only if `hostAgent.enabled=true`)

Temporal Cloud prerequisite (before filling `temir-temporal-worker-secrets`):

1. Create a Temporal Cloud namespace (for example `production`).
2. Create worker credentials for that namespace (API key or mTLS cert/key).
3. Ensure `TEMPORAL_ADDRESS` and `TEMPORAL_NAMESPACE` in your secret/config map to that exact namespace.

### 8.3 Apply secrets using the repository scripts

Clone the repo on the server (only needed for running scripts):

```bash
cd ~
git clone https://github.com/Kayrakan/temir.git
cd temir
```

Create a secrets folder:

```bash
mkdir -p "$HOME/.temir/secrets/production"
chmod 700 "$HOME/.temir/secrets/production"
```

Generate signing keys (required):

```bash
openssl genpkey -algorithm ED25519 -out "$HOME/.temir/secrets/production/run-token-private.pem"
openssl genpkey -algorithm ED25519 -out "$HOME/.temir/secrets/production/receipt-signing-private.pem"
chmod 600 "$HOME/.temir/secrets/production/"*.pem
```

Create env-files. Example: `$HOME/.temir/secrets/production/temir-api-secrets.env`

```bash
cat >"$HOME/.temir/secrets/production/temir-api-secrets.env" <<'EOF'
INTEGRATION_KEY_PEPPER=<random-long-secret>
INTERNAL_API_TOKEN=<random-long-secret>
EOF
```

Create file-mapping. Example: `$HOME/.temir/secrets/production/temir-api-secrets.files`

```bash
cat >"$HOME/.temir/secrets/production/temir-api-secrets.files" <<'EOF'
RUN_TOKEN_PRIVATE_KEY=run-token-private.pem
RECEIPT_SIGNING_PRIVATE_KEY=receipt-signing-private.pem
EOF
```

Apply all secrets:

```bash
./scripts/deploy/apply-k8s-secrets.sh \
  --namespace temir-production \
  --secrets-dir "$HOME/.temir/secrets/production" \
  --skip-missing
```

Verify:

```bash
kubectl -n temir-production get secret | grep -E '^(ghcr-pull-secret|temir-)'
kubectl -n temir-production describe secret temir-api-secrets | head
```

> [!IMPORTANT]
> Never commit these `.env` files. Treat the server as the “secrets source of truth” unless you adopt a secrets manager.

---

## 9) Supabase Postgres: connectivity + TLS (pooler + CA)

### 9.1 Two databases

Temir uses **two separate Postgres databases**:

- Control DB (`CONTROL_DB_URL`)
- Ledger DB (`LEDGER_DB_URL`)

### 9.2 Pooler endpoints (recommended)

For production apps, prefer Supabase **pooler endpoints**:

- More resilient under bursty traffic (pgBouncer)
- Often avoids IPv6-only problems for pods

Format:

```text
postgresql://postgres.<project-ref>:<password>@aws-1-<region>.pooler.supabase.com:5432/postgres
```

#### Pooler vs direct endpoint (and why “session pooler” matters)

Supabase gives you multiple connection options:

- **Direct (db.<ref>.supabase.co:5432)**: connects directly to Postgres.
  - Pros: most “vanilla Postgres” behavior
  - Cons: easier to overload with too many connections; sometimes resolves to IPv6-only

- **Pooler (aws-1-<region>.pooler.supabase.com:5432)**: connects to pgBouncer.
  - Pros: protects the database from connection spikes; often IPv4-friendly
  - Cons: pooler modes have constraints (mostly relevant for exotic session-level features)

Pooler modes:

- **Session pooler**: best for long-lived app pods (typical backend services).
- **Transaction pooler**: best for serverless / very bursty clients (stateless per-query).

If you’re unsure: start with **session pooler**.

### 9.3 TLS / SSL flags (runtime)

Our runtime does **not** depend on `sslmode` query params. Instead it uses flags:

- `CONTROL_DB_SSL=true`
- `CONTROL_DB_SSL_REJECT_UNAUTHORIZED=false` _(pragmatic)_
- or provide `CONTROL_DB_SSL_CA` _(best practice)_

Same for ledger:

- `LEDGER_DB_SSL=true`
- `LEDGER_DB_SSL_REJECT_UNAUTHORIZED=false`
- optionally `LEDGER_DB_SSL_CA`

See `env.production.example` for the full recommended pattern.

### 9.4 How to test connectivity from inside the cluster

Run a debug pod:

```bash
kubectl -n temir-production run net-debug --rm -it --restart=Never --image=nicolaka/netshoot -- sh
```

Then test DNS and port:

```sh
ip -6 route || true
dig +short aws-1-<region>.pooler.supabase.com A
dig +short aws-1-<region>.pooler.supabase.com AAAA
nc -vz aws-1-<region>.pooler.supabase.com 5432
nc -6 -vz aws-1-<region>.pooler.supabase.com 5432 || true
exit
```

---

## 10) Deploying (normal + break-glass)

### 10.1 Normal deploy (recommended)

GitHub → Actions → Deploy → Run workflow → `production`

### 10.2 After deploy: verify in-cluster

```bash
kubectl -n temir-production get pods -o wide
kubectl -n temir-production get ingress -o wide
kubectl -n temir-production get certificate -o wide
```

Confirm public health:

```bash
curl -sv --max-time 10 https://api.temir.ai/health
curl -sv --max-time 10 https://temir.ai/api/health
```

### 10.3 Break-glass manual Helm deploy

Use the commit SHA you want to deploy:

```bash
export NS=temir-production
export TAG=<full-commit-sha>
export REGISTRY=ghcr.io/<github-owner-lowercase>

helm upgrade --install temir-platform ./infra/helm \
  --namespace "$NS" \
  --create-namespace \
  --values ./infra/helm/values-production.yaml \
  --set global.imageTag="$TAG" \
  --set global.imageRegistry="$REGISTRY" \
  --wait \
  --timeout 20m
```

### 10.4 Helm “deep dive” (render → inspect → rollback)

Helm is just a **template engine** + a **release manager**:

- It renders YAML (templates + values)
- It stores release state (so you can `upgrade`, `rollback`, `diff`, `history`)

#### Render what will be applied (no cluster changes)

```bash
export NS=temir-production
export TAG=<full-commit-sha>
export REGISTRY=ghcr.io/<github-owner-lowercase>

helm lint ./infra/helm

helm template temir-platform ./infra/helm \
  --namespace "$NS" \
  --values ./infra/helm/values-production.yaml \
  --set global.imageTag="$TAG" \
  --set global.imageRegistry="$REGISTRY" > /tmp/temir-rendered.yaml

less /tmp/temir-rendered.yaml
```

Optional: server-side validate against the API server (still no apply):

```bash
kubectl apply --dry-run=server -f /tmp/temir-rendered.yaml >/dev/null
```

#### Inspect what’s currently installed

```bash
export NS=temir-production

helm -n "$NS" list
helm -n "$NS" status temir-platform
helm -n "$NS" history temir-platform

helm -n "$NS" get values temir-platform -a
helm -n "$NS" get manifest temir-platform > /tmp/temir-manifest.yaml
grep -n "image:" /tmp/temir-manifest.yaml
```

#### Roll back safely

If an upgrade went bad and you need to go back to the previous revision:

```bash
export NS=temir-production
helm -n "$NS" history temir-platform
helm -n "$NS" rollback temir-platform <revision-number> --wait --timeout 20m
```

#### Understand `--atomic` (important)

- `--atomic` means: if Helm can’t make the release healthy, it **rolls back / uninstalls** automatically.
- Great for _upgrades_ when you already have a stable production.
- For a _first install_, `--atomic` can delete the very pods you need to debug. That’s why our workflow runs the first install **without** `--atomic` and only uses `--atomic` once the release is stable.

#### If Helm errors with Kubernetes client rate limits

If you see errors like `client rate limiter Wait returned an error: context deadline exceeded`, it’s usually Helm waiting while the Kubernetes client is throttled (or the cluster is slow).

Our workflow mitigates this by passing higher client limits to Helm (`--qps` and `--burst-limit`). If you deploy manually, mirror those flags and increase timeouts:

```bash
helm upgrade --install temir-platform ./infra/helm \
  --namespace "$NS" \
  --values ./infra/helm/values-production.yaml \
  --set global.imageTag="$TAG" \
  --set global.imageRegistry="$REGISTRY" \
  --wait \
  --timeout 30m \
  --debug \
  --qps 50 \
  --burst-limit 200
```

---

## 11) Operations cheat-sheet (observe + debug)

### 11.1 The 5 commands you will use constantly

```bash
export NS=temir-production

kubectl -n $NS get pods -o wide
kubectl -n $NS get events --sort-by=.lastTimestamp | tail -n 60
kubectl -n $NS describe pod <pod>
kubectl -n $NS logs <pod> -c <container> --tail=200
kubectl -n $NS logs <pod> -c <container> --previous --tail=200
```

### 11.2 Real-time watch (3 terminals)

Pods:

```bash
kubectl -n $NS get pods -w
```

Events:

```bash
kubectl -n $NS get events --sort-by=.lastTimestamp -w
```

TLS issuance:

```bash
kubectl -n $NS get certificate,challenge,order -w
```

### 11.3 Rollouts, restarts, and “is it actually updated?”

Wait for a Deployment to become ready:

```bash
kubectl -n $NS rollout status deploy/temir-platform-api --timeout=5m
kubectl -n $NS rollout status deploy/temir-platform-web --timeout=5m
kubectl -n $NS rollout status deploy/temir-platform-temporal-worker --timeout=5m
```

Restart a Deployment (forces pods to be recreated with the current spec):

```bash
kubectl -n $NS rollout restart deploy/temir-platform-api
kubectl -n $NS rollout restart deploy/temir-platform-web
```

Show the exact image tag running:

```bash
kubectl -n $NS get deploy temir-platform-api -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
```

### 11.4 Port-forward (debug without exposing extra ports)

API:

```bash
kubectl -n $NS port-forward svc/temir-platform-api 8080:80
# in another terminal:
curl -v http://127.0.0.1:8080/health
```

Web:

```bash
kubectl -n $NS port-forward svc/temir-platform-web 3000:80
# in another terminal:
curl -v http://127.0.0.1:3000/api/health
```

### 11.5 Quick “does the secret/config exist?” checks (safe)

These commands do **not** print secret values — only keys and metadata:

```bash
kubectl -n $NS get configmap temir-platform-config -o yaml | sed -n '1,120p'
kubectl -n $NS describe secret temir-database-secrets | sed -n '1,120p'
kubectl -n $NS describe secret temir-api-secrets | sed -n '1,120p'
```

### 11.6 Network + DNS debugging from inside the cluster

```bash
kubectl -n $NS run net-debug --rm -it --restart=Never --image=nicolaka/netshoot -- sh
```

Inside the shell:

```sh
dig +short api.temir.ai A
dig +short aws-1-<region>.pooler.supabase.com A
nc -vz aws-1-<region>.pooler.supabase.com 5432
exit
```

---

## 12) Common failures and exactly how to debug them

### 12.0 Start with a snapshot (30 seconds)

Before you chase a theory, capture the cluster state **as it is right now**:

```bash
export NS=temir-production

echo "=== Helm ==="
helm -n "$NS" list || true
helm -n "$NS" status temir-platform || true

echo ""
echo "=== Pods ==="
kubectl -n "$NS" get pods -o wide

echo ""
echo "=== Events (latest 60) ==="
kubectl -n "$NS" get events --sort-by=.lastTimestamp | tail -n 60

echo ""
echo "=== Ingress + TLS ==="
kubectl -n "$NS" get ingress -o wide
kubectl -n "$NS" get certificate -o wide || true
```

This snapshot usually tells you which bucket you’re in:

- **image pull** problems (registry / tags / auth)
- **pod spec** problems (secrets, securityContext, missing config)
- **runtime** problems (app crashes, DB errors, external integrations)
- **ingress/TLS** problems (cert-manager, DNS, HTTP-01, redirects)

### 12.1 `ImagePullBackOff`

Meaning: node cannot pull the image.

```bash
kubectl -n $NS describe pod <pod>
```

If it says:

- `not found` → wrong tag (CI didn’t push that tag)
- `unauthorized` → missing GHCR pull secret

Confirm what image is configured in the Deployment:

```bash
kubectl -n $NS get deploy temir-platform-api -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
```

If the error is `unauthorized`:

1. Confirm the pull secret exists:

```bash
kubectl -n $NS get secret ghcr-pull-secret
```

2. Confirm the pod spec references it:

```bash
kubectl -n $NS get deploy temir-platform-api -o jsonpath='{.spec.template.spec.imagePullSecrets}{"\n"}'
```

3. Create/fix the secret (see [8) Kubernetes secrets](#8-kubernetes-secrets-runtime-config)), then restart:

```bash
kubectl -n $NS rollout restart deploy/temir-platform-api
```

If the error is `not found`:

1. Confirm you are deploying the right SHA (Actions → Deploy run → check the “Deploy with Helm” step).
2. Confirm the image exists in GHCR for that SHA (GitHub → Packages → `temir-api` → tags).
3. If you manually deployed, double-check:
   - `global.imageRegistry` uses **lowercase** owner (`ghcr.io/<owner-lowercase>`)
   - `global.imageTag` equals the full commit SHA (not the short SHA)

### 12.2 `CreateContainerConfigError`

Meaning: Kubernetes refused to start the container (bad pod spec).

```bash
kubectl -n $NS describe pod <pod>
```

Common root causes:

- missing Secret keys referenced by envFrom
- `runAsNonRoot=true` + Dockerfile uses a **non-numeric** user (like `USER api`)

To identify the exact cause, the pod events are usually explicit:

```bash
kubectl -n $NS describe pod <pod> | sed -n '1,220p'
```

If it’s missing a Secret (or a Secret key), you’ll see messages like:

- `secret "temir-..." not found`
- `couldn't find key ... in Secret ...`

Fix by creating/updating the secret (see [8) Kubernetes secrets](#8-kubernetes-secrets-runtime-config)) and restarting the Deployment.

If it’s the `runAsNonRoot` problem, you’ll see an error like:

```text
container has runAsNonRoot and image has non-numeric user (api), cannot verify user is non-root
```

That means:

- Kubernetes is configured to enforce non-root (good)
- But the image declares a user like `USER api` (string)
- Kubernetes cannot prove that user is non-root, so it refuses to start it

Best practice for Dockerfiles:

```dockerfile
RUN addgroup --gid 1001 app && adduser --uid 1001 --gid 1001 --disabled-password app
USER 1001:1001
```

Best practice for Kubernetes (already in `infra/helm/values.yaml`):

- `global.podSecurityContext.runAsNonRoot: true`
- `global.podSecurityContext.runAsUser: 1001`
- `global.podSecurityContext.runAsGroup: 1001`

### 12.3 `CrashLoopBackOff`

Meaning: the process starts and exits repeatedly (application/runtime failure).

```bash
kubectl -n $NS logs <pod> -c <container> --previous --tail=200
kubectl -n $NS describe pod <pod> | tail -n 80
```

Common root causes (real-world patterns):

- **Missing runtime deps inside the image**:
  - `Error: Cannot find module '...'`
  - Fix: Dockerfile/build pipeline must install production dependencies and copy them into the runtime image.
- **Native module / libc mismatch** (common with Alpine):
  - `ERR_DLOPEN_FAILED ... ld-linux-x86-64.so.2: No such file or directory`
  - Fix: use a glibc-based base image (Debian/Ubuntu) or install compatibility layers intentionally.
- **External dependency misconfig**:
  - DB connection errors, Temporal auth errors, missing required env vars

The golden rule: trust the container logs first — they will tell you exactly what the process crashed on.

### 12.4 API probes fail (404 / timeout)

Our production probes hit:

- API: `GET /health` on port `4000`

If you see readiness/liveness 404, your app is not serving `/health`.

How to verify from inside the pod:

```bash
kubectl -n $NS exec -it <api-pod> -c api -- sh -lc 'wget -qO- http://127.0.0.1:4000/health || true'
```

Code-level best practice (NestJS):

- keep `/health` stable and not behind version prefixes

Example: keep a stable `/health` even if you use a global `/v1` prefix.

In NestJS `main.ts`:

```ts
// Example only — adapt to your codebase conventions.
app.setGlobalPrefix('v1', {
  exclude: ['health'],
});
```

And a minimal controller:

```ts
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  health() {
    return { ok: true };
  }
}
```

Alternative (if you intentionally want probes on a versioned path): change probes in Helm values.
Example for `infra/helm/values-production.yaml`:

```yaml
api:
  livenessProbe:
    httpGet:
      path: /v1/health
      port: 4000
  readinessProbe:
    httpGet:
      path: /v1/health
      port: 4000
```

The probes are defined in:

- `infra/helm/values.yaml` (defaults)
- `infra/helm/templates/api/deployment.yaml` (wired into the Deployment)

### 12.5 Verify Deployment fails with TLS error / self-signed cert

Symptom:

- `curl https://api.temir.ai/health` fails with a certificate error

Meaning:

- Let’s Encrypt did not issue a cert; ingress-nginx is serving its default self-signed cert.

Debug:

```bash
kubectl -n $NS get certificate,certificaterequest,challenge,order
kubectl -n $NS describe certificate temir-production-tls
kubectl -n cert-manager logs deploy/cert-manager --tail=200
kubectl -n ingress-nginx logs deploy/ingress-nginx-controller --tail=200
```

Step-by-step debugging (when it’s stuck or you see 502/redirect issues):

1. Confirm DNS points to your ingress IP (A records):

```bash
dig +short api.temir.ai A
kubectl -n ingress-nginx get svc ingress-nginx-controller -o wide
```

2. Confirm HTTP (port 80) is reachable from the public internet:

```bash
curl -sv --max-time 10 http://api.temir.ai/.well-known/acme-challenge/test || true
```

You might get a 308 redirect to HTTPS — that is okay as long as the **solver ingress** serves the token path correctly.

3. Inspect the Challenge state (this tells you what cert-manager is waiting for):

```bash
kubectl -n $NS get challenge -o wide
kubectl -n $NS describe challenge | sed -n '1,200p'
```

If Challenges show:

```text
Waiting for HTTP-01 challenge propagation: wrong status code '502', expected '200'
```

then ingress-nginx is returning a 502 while trying to reach the HTTP01 solver backend.

4. Check solver pods + ingresses exist:

```bash
kubectl -n $NS get pods | grep cm-acme-http-solver || true
kubectl -n $NS get ingress | grep cm-acme-http-solver || true
kubectl -n $NS get svc | grep cm-acme-http-solver || true
```

5. Reproduce the HTTP-01 request from inside the cluster (best signal)

Get a token from one Challenge:

```bash
CHALLENGE_NAME="$(kubectl -n $NS get challenge -o name | head -n 1 | sed 's#challenge.acme.cert-manager.io/##')"
TOKEN="$(kubectl -n $NS get challenge \"$CHALLENGE_NAME\" -o jsonpath='{.spec.token}')"
DOMAIN="$(kubectl -n $NS get challenge \"$CHALLENGE_NAME\" -o jsonpath='{.spec.dnsName}')"
echo "domain=$DOMAIN token=$TOKEN"
```

Then curl the ingress controller service with the right Host header:

```bash
kubectl -n $NS run net-debug --rm -it --restart=Never --image=nicolaka/netshoot -- sh -lc "
  curl -sv --max-time 10 \
    -H 'Host: $DOMAIN' \
    http://ingress-nginx-controller.ingress-nginx.svc.cluster.local/.well-known/acme-challenge/$TOKEN
"
```

If that still returns 502, focus on:

- **NetworkPolicy enforcement**: a namespace-wide default-deny policy can block ingress-nginx → solver pods.
  - Our chart includes explicit allow rules for solver pods in `infra/helm/templates/network-policies.yaml`.
  - Verify they exist:

```bash
kubectl -n $NS get networkpolicy | grep acme || true
```

- **Ingress misrouting**: ensure the solver ingress exists and is not shadowed by another ingress rule.
- **Firewall / security group**: port 80 must be open publicly for HTTP-01.
- **DNS / proxying**: avoid AAAA records or external proxies until issuance is stable.

Once the Certificate becomes Ready, ingress-nginx will stop serving the default self-signed certificate and the GitHub “Verify Deployment” job will pass.

### 12.6 HPA warnings: “no metrics returned”

Meaning:

- metrics-server is missing or unhealthy.

```bash
kubectl get apiservices | grep metrics
kubectl -n kube-system get pods | grep metrics
```

### 12.7 “Run Migrations” fails (Flyway)

This happens before Helm deploys. Typical symptoms:

#### A) `gzip: stdin: not in gzip format` when installing Flyway

Meaning: the Flyway tarball download did not produce a valid `.tar.gz` (often an HTML error page or a partial download).

How to reproduce/debug on the runner/server:

```bash
FLYWAY_VERSION=10.10.0
URL="https://download.red-gate.com/maven/release/com/redgate/flyway/flyway-commandline/${FLYWAY_VERSION}/flyway-commandline-${FLYWAY_VERSION}-linux-x64.tar.gz"

curl -fsSL --retry 3 --retry-delay 2 -o /tmp/flyway.tgz "$URL"
file /tmp/flyway.tgz
tar -tzf /tmp/flyway.tgz >/dev/null
```

If `tar -tzf` fails:

- re-run (transient network failures do happen)
- verify you can reach the download host from the runner node
- if it consistently fails, pinning a different mirror/version or adding more retries is reasonable

#### B) Flyway connects but Postgres errors: `database "...” does not exist`

Meaning: your connection string points to a database name that isn’t created.

Supabase note:

- The Supabase “project name” (e.g. `temir-control`) is **not** the database name.
- The default DB is usually `postgres`.
- Use the “Direct connection” or “Pooler connection” string from Supabase project settings.

#### C) Flyway fails TLS negotiation to Supabase

Flyway uses JDBC. Add `?sslmode=require` to `CONTROL_DB_URL` / `LEDGER_DB_URL` in GitHub Environment secrets (for migrations).

Example:

```text
postgresql://postgres.<project-ref>:<password>@aws-1-<region>.pooler.supabase.com:5432/postgres?sslmode=require
```

### 12.8 Helm fails: “Namespace exists and cannot be imported into the current release”

This classic Helm error looks like:

```text
Namespace "temir-runners" exists and cannot be imported into the current release: invalid ownership metadata
```

Root cause: Helm is trying to “own” a resource (a Namespace) that already exists but is not labeled/annotated as part of this Helm release.

Best-practice fix (what we do in production):

- Do **not** let Helm manage the runners namespace lifecycle.
- Keep `runners.createNamespace=false` in `infra/helm/values-production.yaml`.
- Ensure the namespace exists before Helm deploys (our workflow does this).

If you already created `temir-runners` manually and it’s empty, the simplest recovery is:

```bash
kubectl delete namespace temir-runners
# then re-run the Deploy workflow (it will recreate + label it)
```

> [!WARNING]
> Deleting the namespace deletes all runner Jobs/pods and related resources. Only do this if you understand the impact.

Last-resort (not recommended): adopt the namespace into Helm by adding the required metadata. This is risky in production and generally not worth it compared to managing namespaces as cluster bootstrap.

### 12.9 Database connection errors from pods

Common symptoms in API logs:

#### A) `ENETUNREACH <ipv6>` (pods can’t reach IPv6)

Meaning: the **node** might have IPv6, but your **pod network** (CNI) does not provide IPv6 egress.

Fixes:

- Prefer Supabase pooler endpoints that resolve to IPv4
- Or run a CNI that supports IPv6 pod egress (advanced; not a “single node MVP” move)

#### B) `self-signed certificate in certificate chain`

Meaning: TLS is on, but Node rejects the server’s CA chain.

Fixes:

- Pragmatic: set `*_DB_SSL_REJECT_UNAUTHORIZED=false` (TLS encrypted, CA not verified)
- Best practice: set `*_DB_SSL_CA` to a trusted CA bundle and keep `*_DB_SSL_REJECT_UNAUTHORIZED=true`

These flags are wired from the Helm ConfigMap (`temir-platform-config`) into the API Deployment (`infra/helm/templates/api/deployment.yaml`).

### 12.10 Temporal worker shows “Request unauthorized”

Symptom (worker logs):

```text
PermissionDenied ... "Request unauthorized."
```

Meaning: your Temporal Cloud credentials/namespace are incorrect or missing.

Checklist:

```bash
kubectl -n $NS describe secret temir-temporal-worker-secrets | sed -n '1,160p'
kubectl -n $NS get configmap temir-platform-config -o yaml | sed -n '1,200p'
```

Confirm:

- The Temporal **address** + auth (API key or mTLS) are present in `temir-temporal-worker-secrets`
- `TEMPORAL_NAMESPACE` and `TEMPORAL_TASK_QUEUE` in the ConfigMap match your Temporal Cloud setup

---

## 13) Scaling beyond one node (runner node first)

The first scaling move is usually: add a dedicated node for runners.

1. Add a second node and join it to K3s.
2. Label it:

```bash
kubectl label node <runner-node> temir.nodepool=runners
kubectl taint node <runner-node> temir.nodepool=runners:NoSchedule
```

3. Label your system node:

```bash
kubectl label node <system-node> temir.nodepool=system
```

4. Set `nodeSelector` + `tolerations` in `infra/helm/values-production.yaml` to pin workloads to the correct node pools.

---

## 14) Appendix (glossary + repo map)

### 14.1 Glossary (Kubernetes + Helm)

If you’re new to Kubernetes, these definitions make the logs “click”:

- **Cluster**: the whole Kubernetes system (API server + nodes + networking).
- **Node**: the machine running workloads (your Hetzner server).
- **Namespace**: a partition inside the cluster (think “virtual folder”). We use `temir-production` and `temir-runners`.
- **Deployment**: the desired state for a set of pods (“run 1 API pod, keep it running”).
- **Pod**: the smallest schedulable unit (usually one container here).
- **Service**: stable DNS name + virtual IP in the cluster (e.g. `temir-platform-api`).
- **Ingress**: HTTP routing from the internet to Services (handled by ingress-nginx).
- **ConfigMap**: non-secret key/value config consumed by pods.
- **Secret**: sensitive key/value config consumed by pods (tokens, DB URLs, keys).
- **Helm chart**: a folder that renders Kubernetes YAML using templates + values (`infra/helm`).
- **Helm release**: an installed instance of a chart (`temir-platform` in `temir-production`).
- **kubeconfig**: file that tells `kubectl` how to talk to your cluster (`$HOME/.kube/config`).

### 14.2 “Where do I change X?” (practical map)

- Change domains / hosts:
  - `infra/helm/values-production.yaml` → `ingress.hosts.*.host`
- Change TLS issuer / cert-manager behavior:
  - `infra/helm/values-production.yaml` → `ingress.annotations['cert-manager.io/cluster-issuer']`
  - Cluster resource: `ClusterIssuer letsencrypt-prod`
- Change API/Web probe paths:
  - `infra/helm/values.yaml` → `api.readinessProbe`, `api.livenessProbe`, `web.readinessProbe`, `web.livenessProbe`
  - Or fix the app routes in code (preferred long-term)
- Change image pull secret name:
  - `infra/helm/values-production.yaml` → `global.imagePullSecrets`
  - `.github/workflows/deploy.yml` → required secret list (preflight)
  - Cluster: create `Secret/ghcr-pull-secret` in `temir-production`
- Change runner namespace / quotas:
  - `infra/helm/values-production.yaml` → `runners.*`
  - `.github/workflows/deploy.yml` → “Ensure runner namespace exists” step
- Change DB migration behavior:
  - `.github/workflows/deploy.yml` → Flyway download + migrate steps
  - `scripts/ci/flyway-migrate.sh` → URL parsing + Flyway args
- Change “Verify Deployment” health checks:
  - `.github/workflows/deploy.yml` → `verify` job (`API_URL`, `WEB_URL`, retry loop)

### 14.3 Golden commands (copy/paste)

```bash
export NS=temir-production

# What’s running and why is it failing?
kubectl -n "$NS" get pods -o wide
kubectl -n "$NS" get events --sort-by=.lastTimestamp | tail -n 60

# What did Helm apply?
helm -n "$NS" status temir-platform
helm -n "$NS" get manifest temir-platform | grep -n "image:" | head

# Pod-level debugging
kubectl -n "$NS" describe pod <pod> | sed -n '1,220p'
kubectl -n "$NS" logs <pod> -c <container> --tail=200
kubectl -n "$NS" logs <pod> -c <container> --previous --tail=200
```

## Related documentation

- `docs/deployment/github-actions.md`
- `docs/deployment/hetzner-k3s-two-node.md`
- `env.production.example`
- `infra/helm/values-production.yaml`
