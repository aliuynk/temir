# Temir Infrastructure

**Status**: Active  
**Owner**: Platform / DevOps

---

## Deployment Strategy

Temir is deployed on **Kubernetes (K3s)** running on **Hetzner Cloud** or **Hetzner Dedicated Servers**.

**Key Principles:**

- **K8s-native**: All services deployed via Helm
- **GitOps-ready**: Single source of truth in `infra/helm/`
- **Cloud-agnostic**: No vendor lock-in, runs on any K8s cluster
- **Cost-efficient**: Hetzner offers exceptional value

### Deployment Options

| Option                                                                         | Topology                                                 | Cost      | Use Case                |
| ------------------------------------------------------------------------------ | -------------------------------------------------------- | --------- | ----------------------- |
| [**Single-Node**](../docs/deployment/single-node.md)                           | Single node (current recommendation: CPX42), K3s         | ~€95/mo   | Fastest MVP, easy start |
| [**Two-Node (Runner Separation)**](../docs/deployment/hetzner-k3s-two-node.md) | System + Runner nodes (current recommendation: 2× CPX32) | ~€110/mo  | Runner isolation        |
| **HA (Future)**                                                                | 3+ nodes                                                 | ~€200+/mo | High availability       |

### Single-Node (Recommended Start)

Single node running all workloads (current recommendation: CPX42):

- **Platform services**: API, Web, Temporal Worker, Proxies (temir-production namespace)
- **Runner jobs**: L2/L3 Jobs (temir-runners namespace)

Use `values-production.yaml` for this topology. No node taints/tolerations needed; runner jobs schedule without nodeSelector/tolerations in this mode.

### 2-Node Topology (Runner Separation)

For production with runner isolation:

- **System node**: platform services (API, Web, Temporal worker, proxies, ingress)
- **Runner node**: tainted node for L2 Kubernetes Jobs only

When you add a dedicated runner node, update `values-production.yaml` to:

- Pin platform pods to the system node (`nodeSelector: temir.nodepool=system`)
- Pin runner jobs to the runner node (`runners.nodeSelector` + `runners.tolerations`)

See `docs/deployment/hetzner-k3s-two-node.md` for the full procedure.

This isolates platform workloads from per-run jobs. It is **not HA**; upgrading to HA is covered below.

### NetworkPolicy Note

NetworkPolicy resources are defined in the Helm chart. Enforcement depends on your cluster's CNI/policy controller.
The single-node and production values include the required ingress/egress rules for API, web, proxies, and runners.

### Managed Dependencies

- **Supabase Pro** for Postgres (control + ledger)
- **Temporal Cloud**
- **Upstash Redis** for live updates

---

## Directory Structure

```
infra/
├── helm/                              # Main Helm chart
│   ├── Chart.yaml                     # Chart metadata
│   ├── values.yaml                    # Default values
│   ├── values-staging.yaml            # Staging overrides
│   ├── values-production.yaml         # Production overrides
│   └── templates/
│       ├── _helpers.tpl               # Template helpers
│       ├── configmap.yaml             # Shared configuration
│       ├── serviceaccount.yaml        # Service account
│       ├── ingress.yaml               # Ingress rules
│       ├── pdb.yaml                   # Pod Disruption Budgets
│       ├── api/                       # API service
│       │   ├── deployment.yaml
│       │   ├── service.yaml
│       │   └── hpa.yaml
│       ├── runners/                   # Runner namespace resources (platform L2/L3)
│       │   ├── namespace.yaml
│       │   ├── rbac.yaml
│       │   └── network-policy.yaml
│       ├── web/                       # Web application
│       │   ├── deployment.yaml
│       │   ├── service.yaml
│       │   └── hpa.yaml
│       ├── temporal-worker/           # Temporal worker
│       │   ├── deployment.yaml
│       │   └── hpa.yaml
│       ├── host-agent/                # Host agent
│       │   ├── deployment.yaml
│       │   └── service.yaml
│       ├── slack-proxy/               # Slack egress proxy
│       │   ├── deployment.yaml
│       │   └── service.yaml
│       ├── mcp-gateway/               # MCP gateway
│       │   ├── deployment.yaml
│       │   └── service.yaml
│       └── http-proxy/                # HTTP egress proxy
│           ├── deployment.yaml
│           └── service.yaml
└── k8s/
    └── runners/                       # Legacy/reference runner manifests (Helm is source of truth)
        ├── namespace.yaml
        ├── network-policy.yaml
        ├── priority-classes.yaml
        └── rbac.yaml
```

---

## Quick Start

### Prerequisites

1. **K3s cluster** running on Hetzner
2. **kubectl** configured with cluster access
3. **Helm 3** installed
4. **Secrets** created in the cluster (see Secrets section)

### Deploy to Staging

```bash
# Ensure you're in the project root
cd /path/to/temir

# Deploy with Helm
helm upgrade --install temir-platform ./infra/helm \
  --namespace temir-staging \
  --create-namespace \
  --values ./infra/helm/values-staging.yaml \
  --set global.imageTag=$(git rev-parse HEAD)
```

### Deploy to Production

```bash
helm upgrade --install temir-platform ./infra/helm \
  --namespace temir-production \
  --create-namespace \
  --values ./infra/helm/values-production.yaml \
  --set global.imageTag=$(git rev-parse HEAD) \
  --wait \
  --atomic
```

### Node Labels / Taints (Required)

```bash
# System node (platform workloads)
kubectl label node <system-node> temir.nodepool=system

# Runner node (jobs only)
kubectl label node <runner-node> temir.nodepool=runners
kubectl taint node <runner-node> temir.nodepool=runners:NoSchedule
```

---

## Cluster Setup (K3s on Hetzner)

### Recommended Architecture

```

Note: the diagram above represents the **target HA architecture**. MVP uses 2 nodes as described in the topology section.
┌─────────────────────────────────────────────────────────────────────────────┐
│                              Hetzner Cloud                                   │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │                       Hetzner Load Balancer                          │    │
│  │                         (LB11 / LB21)                                │    │
│  └───────────────────────────────┬─────────────────────────────────────┘    │
│                                  │                                           │
│  ┌───────────────────────────────┼───────────────────────────────────────┐  │
│  │                        K3s Cluster                                     │  │
│  │                                                                        │  │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐                   │  │
│  │  │  Control    │  │  Control    │  │  Control    │                   │  │
│  │  │  Plane 1    │  │  Plane 2    │  │  Plane 3    │                   │  │
│  │  │  (CX21)     │  │  (CX21)     │  │  (CX21)     │                   │  │
│  │  └─────────────┘  └─────────────┘  └─────────────┘                   │  │
│  │                                                                        │  │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐                   │  │
│  │  │  Worker 1   │  │  Worker 2   │  │  Worker 3   │                   │  │
│  │  │  (CX41)     │  │  (CX41)     │  │  (CX41)     │                   │  │
│  │  └─────────────┘  └─────────────┘  └─────────────┘                   │  │
│  │                                                                        │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
│                                                                              │
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐          │
│  │ CX51 (Postgres   │  │ CX51 (Postgres   │  │ Hetzner Storage  │          │
│  │     Control)     │  │     Ledger)      │  │      Box         │          │
│  └──────────────────┘  └──────────────────┘  └──────────────────┘          │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Install K3s

```bash
# First control plane node
curl -sfL https://get.k3s.io | sh -s - server \
  --cluster-init \
  --disable traefik \
  --tls-san <load-balancer-ip>

# Get join token
cat /var/lib/rancher/k3s/server/node-token

# Additional control plane nodes
curl -sfL https://get.k3s.io | sh -s - server \
  --server https://<first-node-ip>:6443 \
  --token <node-token>

# Worker nodes
curl -sfL https://get.k3s.io | sh -s - agent \
  --server https://<control-plane-ip>:6443 \
  --token <node-token>
```

### Install Required Components

```bash
# Ingress NGINX
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --create-namespace

# cert-manager (for Let's Encrypt)
helm repo add jetstack https://charts.jetstack.io
helm install cert-manager jetstack/cert-manager \
  --namespace cert-manager --create-namespace \
  --set installCRDs=true

# Create ClusterIssuer for Let's Encrypt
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

## Secrets Management

Secrets are managed externally and referenced by the Helm chart.

### Required Secrets

Create these secrets in the target namespace before deploying:

```bash
NAMESPACE=temir-staging  # or temir-production

# API Secrets
kubectl create secret generic temir-api-secrets -n $NAMESPACE \
  --from-literal=RUN_TOKEN_PRIVATE_KEY="$(cat run-token.pem)" \
  --from-literal=INTERNAL_API_TOKEN="your-internal-token" \
  --from-literal=CLERK_SECRET_KEY="sk_live_xxx"

# Database Secrets
kubectl create secret generic temir-database-secrets -n $NAMESPACE \
  --from-literal=CONTROL_DB_URL="postgres://user:pass@host:5432/temir_control" \
  --from-literal=LEDGER_DB_URL="postgres://user:pass@host:5433/temir_ledger"

# External Service Secrets
kubectl create secret generic temir-external-secrets -n $NAMESPACE \
  --from-literal=STRIPE_SECRET_KEY="sk_live_xxx" \
  --from-literal=STRIPE_WEBHOOK_SECRET="whsec_xxx" \
  --from-literal=SLACK_CLIENT_SECRET="xxx" \
  --from-literal=SLACK_SIGNING_SECRET="xxx" \
  --from-literal=S3_ACCESS_KEY_ID="xxx" \
  --from-literal=S3_SECRET_ACCESS_KEY="xxx" \
  --from-literal=REDIS_URL="rediss://default:xxx@xxx.upstash.io:6379"

# Web Secrets
kubectl create secret generic temir-web-secrets -n $NAMESPACE \
  --from-literal=NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_live_xxx"

# Temporal Worker Secrets
kubectl create secret generic temir-temporal-worker-secrets -n $NAMESPACE \
  --from-literal=TEMPORAL_ADDRESS="namespace.account.tmprl.cloud:7233" \
  --from-literal=INTERNAL_API_TOKEN="your-internal-token"

# Proxy Secrets
kubectl create secret generic temir-proxy-secrets -n $NAMESPACE \
  --from-literal=INTERNAL_API_TOKEN="your-internal-token"

Note: Host agent is disabled by default in Helm. Only create host-agent secrets if you explicitly
enable BYOH/legacy host-agent deployment.
```

### Using Sealed Secrets (Recommended)

For GitOps workflows, use Bitnami Sealed Secrets:

```bash
# Install Sealed Secrets controller
helm repo add sealed-secrets https://bitnami-labs.github.io/sealed-secrets
helm install sealed-secrets sealed-secrets/sealed-secrets -n kube-system

# Seal a secret
kubeseal --format yaml < secret.yaml > sealed-secret.yaml
```

### FluxCD + SOPS (Preferred for production GitOps)

If you want true GitOps (cluster continuously reconciles from Git) with encrypted secrets, prefer:

- **FluxCD** for reconciliation
- **SOPS (age)** for encrypting `Secret` manifests in Git

See `docs/deployment/gitops-flux-sops.md`.

---

## Monitoring & Observability

### Install Monitoring Stack

```bash
# Prometheus + Grafana
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring --create-namespace \
  --set prometheus.prometheusSpec.serviceMonitorSelectorNilUsesHelmValues=false

# Loki for logs
helm repo add grafana https://grafana.github.io/helm-charts
helm install loki grafana/loki-stack \
  --namespace monitoring \
  --set promtail.enabled=true
```

### Enable ServiceMonitors

Set in values:

```yaml
monitoring:
  serviceMonitor:
    enabled: false
```

---

## Scaling Guidelines

For MVP (2× CPX32) we run **one system node**, so scaling primarily protects against **pod-level failures**
and provides **headroom** (not node failure HA).

### API Service

- **MVP baseline**: 1 replica (HPA 1→2)
- **Scale trigger**: CPU > 70% (and/or request latency/error rate via custom metrics later)
- **HA baseline (future)**: 2–3 replicas across ≥2 system nodes

### Temporal Worker

- **MVP baseline**: 1 replica (HPA 1→3)
- **Scale trigger**: CPU > 60% (plus workflow/task queue latency signals)
- **Note**: Slow scale-down to avoid killing active workflows
- **HA baseline (future)**: 2+ replicas across ≥2 system nodes

### Web

- **MVP baseline**: 1 replica (HPA 1→2)
- **Scale trigger**: CPU > 70%
- **HA baseline (future)**: 2+ replicas across ≥2 system nodes

---

## Cost Estimate (Hetzner Cloud)

### MVP Production (2× CPX32)

> Note: Hetzner pricing is region-dependent and changes over time. Treat these as ranges.

| Resource                    | Spec  | Qty | Est. monthly |
| --------------------------- | ----- | --- | ------------ |
| System node (K3s server)    | CPX32 | 1   | €11–€26      |
| Runner node (K3s agent)     | CPX32 | 1   | €11–€26      |
| Load Balancer (recommended) | LB11  | 1   | ~€5–€6       |
| Storage Box (optional)      | BX10+ | 1   | ~€4–€10      |

Managed services (non-Hetzner, varies by plan/usage):

- **Supabase Pro** (Postgres)
- **Temporal Cloud**
- **Upstash Redis**

---

## Troubleshooting

### Common Issues

**Pods not starting**

```bash
kubectl describe pod <pod-name> -n temir-staging
kubectl logs <pod-name> -n temir-staging
```

**Database connection issues**

```bash
# Test from a debug pod
kubectl run -it --rm debug --image=postgres:16 --restart=Never -- \
  psql "$CONTROL_DB_URL"
```

**Ingress not working**

```bash
kubectl get ingress -n temir-staging
kubectl describe ingress temir-platform -n temir-staging
kubectl logs -n ingress-nginx -l app.kubernetes.io/name=ingress-nginx
```

**Certificate issues**

```bash
kubectl get certificate -n temir-staging
kubectl describe certificate temir-staging-tls -n temir-staging
kubectl logs -n cert-manager -l app=cert-manager
```

---

## Changelog

| Date       | Change                                             |
| ---------- | -------------------------------------------------- |
| 2024-12-06 | Removed Terraform, Docker Compose production files |
| 2024-12-06 | Implemented complete Helm chart with all services  |
| 2024-12-06 | Updated CI/CD for K3s/ghcr.io deployment           |
| 2024-12-06 | Added environment-specific values files            |
