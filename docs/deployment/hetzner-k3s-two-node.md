# Deployment: Hetzner K3s (Two-Node Runner Separation)

**Status**: MVP Production Design  
**Owner**: Platform / Infrastructure

> [!TIP]
> For the simplest MVP, consider starting with [Single-Node](./single-node.md) (single node, current recommendation: 1× CPX42). The 2-node setup below is recommended when you need runner isolation or plan to scale beyond single-node capacity.

---

## Goals

- Run Temir on a **two-node Hetzner Cloud** cluster (current recommendation: **2× CPX32**, x86_64) with **Kubernetes from day 1**
- Keep costs minimal while preserving a clean path to scale (more nodes, dedicated DB, managed services)
- Split responsibilities:
  - **System node**: K3s server + platform services
  - **Runner node**: K3s agent dedicated to L2 execution Jobs
- Use **managed services** for critical dependencies:
  - **Supabase Pro** for Postgres
  - **Temporal Cloud** for workflow orchestration
  - **Upstash Redis** for live updates (SSE/pub-sub)

## Non-goals (for this phase)

- Multi-region / multi-cluster
- Managed Kubernetes (GKE/EKS/AKS)
- “Perfect” HA for the database (we’ll design the path, but not pay for it yet)

---

## 0) Target Topology (MVP, Two-Node)

**Cluster:** single K3s cluster

- Node `temir-system-1` (CPX32, K3s `server`)
  - Runs: ingress controller, cert-manager, platform Deployments (`api`, `web`, `temporal-worker`, `http-proxy`, `slack-proxy`)
  - Labeled: `temir.nodepool=system`
- Node `temir-runner-1` (CPX32, K3s `agent`)
  - Runs: per-run Kubernetes Jobs only (`temir-runners` namespace)
  - Labeled: `temir.nodepool=runners`
  - Tainted: `temir.nodepool=runners:NoSchedule`

**Namespaces**

- `temir-production` (Helm release namespace): platform services
- `temir-runners` (runner namespace): per-run `Job` pods + runner RBAC + quotas
- `ingress-nginx`, `cert-manager` (cluster add-ons)
- Optional later: `monitoring` (Prometheus/Grafana/Loki/Tempo/Otel)

**Key safety property**

- Platform pods use `nodeSelector: temir.nodepool=system` (values files).
- Runner jobs are scheduled via Helm values (`runners.nodeSelector` + `runners.tolerations`) injected into the API, so Jobs land only on runner nodes.
- Runner namespace has `ResourceQuota` + `LimitRange` to enforce ceilings even if the application misbehaves.

**Helm values**

- Start from `infra/helm/values-production.yaml`.
- Apply the runner-separation scheduling settings shown in `docs/deployment/values-production.two-node.yaml`.

This is **not HA**: if `temir-system-1` is down, the public platform is down. The runner node protects platform stability, not availability.

## 1) Provision Hetzner infrastructure

### Servers

- Create two **CPX32** servers (Ubuntu 24.04 LTS recommended):
  - `temir-system-1` (K3s server)
  - `temir-runner-1` (K3s agent)
- Create a **private network** (e.g. `10.10.0.0/24`) and attach both servers.
- Assign the private IPs explicitly (or record them), e.g.:
  - `temir-system-1`: `10.10.0.10`
  - `temir-runner-1`: `10.10.0.11`

### Firewall

On the public interface:

- Allow: `22/tcp` (SSH), `80/tcp` (HTTP), `443/tcp` (HTTPS)
- Optionally allow: `6443/tcp` (Kubernetes API) **only from your office/VPN IPs** (or don’t expose it at all)

On the private interface (between nodes):

- Allow K3s/cluster traffic (at minimum): `6443/tcp`, `8472/udp` (flannel VXLAN), and `10250/tcp` (kubelet)
- Easiest: allow **all traffic within the private subnet** and keep it private.

---

## 2) Install K3s (system node)

On `temir-system-1`:

1. Install K3s server (disable Traefik; we’ll use `ingress-nginx`):

```bash
curl -sfL https://get.k3s.io | INSTALL_K3S_EXEC="server --disable traefik --node-ip 10.10.0.10 --advertise-address 10.10.0.10" sh -
```

2. Copy kubeconfig to your local machine:

```bash
sudo cat /etc/rancher/k3s/k3s.yaml
```

Replace `127.0.0.1` with the **public IP** or a DNS name that reaches the server.

---

## 3) Join runner node to the cluster

On `temir-system-1`, get the join token:

```bash
sudo cat /var/lib/rancher/k3s/server/node-token
```

On `temir-runner-1`:

```bash
curl -sfL https://get.k3s.io | K3S_URL="https://10.10.0.10:6443" K3S_TOKEN="<NODE_TOKEN>" INSTALL_K3S_EXEC="agent --node-ip 10.10.0.11" sh -
```

Verify:

```bash
kubectl get nodes -o wide
```

---

## 4) Dedicate the runner node to L2 Jobs

Temir’s host-controller schedules L2 Kubernetes Jobs using:

- `nodeSelector: temir.nodepool=runners`

Label and taint the runner node:

```bash
kubectl label node temir-runner-1 temir.nodepool=runners
kubectl taint node temir-runner-1 temir.nodepool=runners:NoSchedule
```

Then ensure the runner Job spec includes a toleration for that taint (Temir already sets this in the job manifest generation).

Repeatable alternative:

- `scripts/deploy/label-runner-node.sh --node temir-runner-1`

Platform workloads (API, Web, Temporal worker, proxies, ingress) should be pinned to the system node:

```bash
kubectl label node temir-system-1 temir.nodepool=system
```

---

## 5) Ingress + TLS + DNS (Recommended Production Setup)

You have two viable ingress setups:

### Option A (recommended): Hetzner Load Balancer + ingress-nginx

Why:

- Stable IP/DNS entrypoint from day 1
- Clean path to HA and more system nodes later

Steps:

1. Create a Hetzner **Load Balancer** (LB11 is enough for MVP).
2. Point it at your cluster nodes (or use the Hetzner Cloud Controller Manager so `Service type=LoadBalancer` provisions it automatically).
3. Install `ingress-nginx` and expose it as `LoadBalancer`.
4. Create DNS records:
   - `api.temir.ai` → LB IPv4
   - `console.temir.ai` → LB IPv4
5. Install `cert-manager` and a production `ClusterIssuer`.

### Option B (minimal): Public IP on `temir-system-1` (no LB)

Why:

- Cheapest, fastest bootstrap

Tradeoffs:

- IP changes if you rebuild the system node (DNS churn)
- No ready-made HA path (you’ll add an LB later anyway)

---

## 6) Install cluster essentials

These are cluster add-ons, not part of Temir’s Helm chart.

### Ingress (recommended: ingress-nginx)

Install `ingress-nginx` and expose it (minimal-cost option: K3s ServiceLB / klipper-lb):

```bash
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo update
kubectl create namespace ingress-nginx
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  -n ingress-nginx \
  --set controller.service.type=LoadBalancer
```

### TLS (cert-manager)

```bash
helm repo add jetstack https://charts.jetstack.io
helm repo update
kubectl create namespace cert-manager
helm upgrade --install cert-manager jetstack/cert-manager \
  -n cert-manager \
  --set crds.enabled=true
```

Create `ClusterIssuer` resources for Let’s Encrypt (staging + prod) that match your ingress annotations.

### NetworkPolicy enforcement

The Helm chart defines NetworkPolicies. Enforcement depends on your cluster's CNI/policy controller.
Validate that policies are active; if they are not enforced, you lose isolation between platform and runners.

---

## 6) Database setup (managed: Supabase Pro)

Use **Supabase Pro** for managed Postgres. Provision:

- **Two databases** (or separate projects for stronger isolation):
  - `temir_control`
  - `temir_ledger`
- **Pooler endpoints** for application traffic (recommended).
- **SSL required** on all connections.

Minimum you must provide to Kubernetes (in `temir-database-secrets`):

- `CONTROL_DB_URL`
- `LEDGER_DB_URL`

Optional hardening (recommended later):

- Supabase **PITR** enabled + retention policy
- Read replicas for analytics and reporting
- Separate projects for control vs ledger data

---

## 7) Temporal Cloud (required)

The Helm chart deploys the **Temporal worker**, but **Temporal Cloud** provides the server.

Before wiring Kubernetes secrets:

1. Create a Temporal Cloud namespace (for example `production`) in your Temporal account.
2. Create worker credentials for that namespace (API key or mTLS cert/key).

Set the Temporal Cloud connection in `temir-temporal-worker-secrets`:

- `TEMPORAL_ADDRESS=<namespace>.<account>.tmprl.cloud:7233`
- If using mTLS, store client certs/keys in secrets and mount into the worker.

Also set `TEMPORAL_NAMESPACE` in config:

- `TEMPORAL_NAMESPACE=production`

---

## 8) Upstash Redis for live updates (required for horizontal API)

Temir uses Redis pub/sub for live run events when the API scales horizontally.

Set in `temir-external-secrets`:

- `REDIS_URL` (Upstash connection string)

And enable in the ConfigMap:

- `EVENT_BUS_MODE=redis`

---

## 9) Kubernetes secrets (required)

The Temir Helm chart expects these secret names by default (see `infra/helm/values.yaml`):

- `temir-api-secrets`
- `temir-database-secrets`
- `temir-external-secrets`
- `temir-web-secrets`
- `temir-temporal-worker-secrets`
- `temir-proxy-secrets`

Note: host-agent is disabled by default in Helm. Only create host-agent secrets if you explicitly
enable BYOH/legacy host-agent deployment.

Create them in the target namespace:

```bash
kubectl create namespace temir-staging --dry-run=client -o yaml | kubectl apply -f -
kubectl -n temir-staging create secret generic temir-database-secrets \
  --from-literal=CONTROL_DB_URL='postgresql://postgres.<control-project-ref>:<password>@aws-1-<region>.pooler.supabase.com:5432/postgres?sslmode=require' \
  --from-literal=LEDGER_DB_URL='postgresql://postgres.<ledger-project-ref>:<password>@aws-1-<region>.pooler.supabase.com:5432/postgres?sslmode=require'
```

Repeat for the other secrets based on `env.production.example` and `docs/environment-configuration.md`.

If you prefer a repeatable flow, use:

- `scripts/deploy/apply-k8s-secrets.sh` (env-file + file-backed key support)

---

## 10) GitHub Actions deployment wiring

The pipeline in `.github/workflows/deploy.yml` requires these GitHub secrets:

- `CONTROL_DB_URL`
- `LEDGER_DB_URL`

For **staging** (optional), the `deploy-staging` job runs on GitHub-hosted runners and expects:

- `KUBECONFIG` (base64-encoded kubeconfig)

For **production**, the `deploy-production` job runs on a self-hosted runner labeled `temir-k3s`
on the cluster node and uses the local kubeconfig at `$HOME/.kube/config`.

It also expects these GitHub **Environment Variables** (staging + production) for the **web build**:

- `NEXT_PUBLIC_API_BASE_URL`
- `NEXT_PUBLIC_ROOT_DOMAIN`
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_SENTRY_DSN` (optional)

It deploys:

- Namespace: `temir-staging` or `temir-production` (manual workflow dispatch)
- Helm release: `temir-platform`
- Chart: `infra/helm`

See `docs/deployment/github-actions.md` for the operational guide.

Production-grade alternative (recommended long-term):

- FluxCD + SOPS (age) for true GitOps + encrypted Secrets in Git
- See `docs/deployment/gitops-flux-sops.md`

---

## 11) First deploy checklist

- DNS records exist for your ingress hosts (staging or production)
- Ingress controller is running and has a public IP
- cert-manager issuers exist and can solve ACME challenges
- Temporal Cloud reachable from the cluster
- Supabase Postgres reachable from the cluster (SSL required)
- Upstash Redis reachable from the cluster
- All required K8s secrets exist in the target namespace
- Runner node is labeled/tainted and visible to the cluster

---

## 12) Runner quotas + backpressure (Do not skip)

**Cluster limits**

CPX32 is a small node size (4 vCPU / 8 GB). With a dedicated runner node, your effective runner capacity is tight by design.

Temir enforces runner safety at three layers:

1. **Scheduling isolation**
   - Runner node taint + job tolerations/nodeSelector
2. **Namespace ceilings**
   - `ResourceQuota` + `LimitRange` in `temir-runners` (from Helm values)
3. **Application backpressure**
   - API host-controller caps concurrent runner pods via `MAX_CONCURRENT_JOBS` (see `infra/helm/values-production.yaml`)

If you change any one of these, keep the other two aligned.

---

## 13) Observability + alerting (MVP baseline)

Recommended MVP setup:

- **Sentry** (already supported via envs): app errors + basic performance
- **kube-prometheus-stack**: cluster + workload metrics (Prometheus, Alertmanager, Grafana, node-exporter)
- **Loki**: logs (or ship logs to a hosted provider)
- **OTel Collector + Tempo** (optional): traces; Temir already supports OTLP export

For Temir’s baseline trace stack, use:

```bash
bash scripts/deploy/install-observability-stack.sh \
  --namespace observability \
  --grafana-host grafana.temir.ai \
  --grafana-auth github
```

Detailed runbook: `docs/deployment/observability-baseline.md`.

Minimum alerts to wire before calling this “production”:

- NodeNotReady, DiskPressure
- PodCrashLoopBackOff / high restart rate (API, Worker, Ingress)
- Ingress 5xx rate / latency (p95)
- Certificate expiration (<= 7d)
- Runner saturation (runner pods pending for > N minutes / quota close to hard limits)
- DB connectivity failures (Supabase pooler) + Temporal Cloud connectivity failures

---

## 14) Backups + DR

Because core dependencies are managed (Supabase/Temporal/Upstash), the cluster should remain mostly stateless.

Back up / protect:

- **Supabase Pro**: enable PITR + retention appropriate for your SLA, verify restore runbook quarterly.
- **Object storage** (artifacts/outputs): enable versioning + lifecycle policies where supported.
- **Run token private key / signing material**: store in your secrets system and back it up (this is a true “keys to the kingdom” asset).
- **GitOps state** (if adopted): repo is the restore point; cluster can be rehydrated from Git + secrets.

DR MVP posture:

- Recreate the 2-node cluster from IaC, re-apply add-ons, re-deploy Helm, validate external connectivity.
- RPO/RTO is dominated by Supabase restore time + DNS cutover.

---

## 15) Cost ranges (order-of-magnitude)

Infrastructure (Hetzner):

- 2× CPX32 nodes: ~€22–€52 / month (region-dependent)
- Optional LB11: ~€5–€6 / month (+ traffic)
- Optional Storage Box for backups/log export: ~€4–€10 / month

Managed services (non-Hetzner; varies by plan/usage):

- Supabase Pro (Postgres): typically tens to low hundreds USD/month depending on compute + PITR
- Upstash Redis: typically tens to low hundreds USD/month depending on throughput + retention
- Temporal Cloud: usage-based; budget for tens to hundreds USD/month for MVP depending on workflow volume/retention

---

## 16) Upgrade triggers + path to HA and more runner nodes

### Triggers (when to move beyond MVP)

- Any uptime requirement above “best effort” (because MVP is 1 system node)
- Ingress is a single point of failure you cannot accept
- Runner is saturated (pending pods/timeouts) for sustained periods
- You need profiles above what CPX32 can realistically schedule (e.g., `job_medium`, `container_large`, `job_large`)

### Path to HA (recommended sequence)

1. Add a **Load Balancer** (if not already).
2. Move to **3 control-plane nodes** (K3s embedded etcd) and **at least 2 system worker nodes**.
3. Taint control-plane nodes (`NoSchedule`) so only system workloads run on system workers.
4. Raise platform replicas (API/Web/Worker) and enforce PDBs and topology spread across workers.
5. Add **more runner nodes** (label+taint `temir.nodepool=runners`) and increase runner quotas/backpressure accordingly.

Runner scaling rule of thumb:

- Prefer **more runner nodes** over raising per-node concurrency when you need predictable tail latency.

## Changelog

- 2026-01-02: Initial draft
- 2026-01-10: Expanded to MVP production design (topology, ingress/TLS/DNS, quotas/backpressure, observability, DR, costs, HA path)
