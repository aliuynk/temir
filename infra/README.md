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

---

## Cluster Setup (K3s on Hetzner)

### Recommended Architecture

```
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
  --from-literal=S3_SECRET_ACCESS_KEY="xxx"

# Web Secrets
kubectl create secret generic temir-web-secrets -n $NAMESPACE \
  --from-literal=NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_live_xxx"

# Temporal Worker Secrets
kubectl create secret generic temir-temporal-worker-secrets -n $NAMESPACE \
  --from-literal=TEMPORAL_ADDRESS="temporal:7233"

# Host Agent Secrets
kubectl create secret generic temir-host-agent-secrets -n $NAMESPACE \
  --from-literal=INTERNAL_API_TOKEN="your-internal-token"

# Proxy Secrets
kubectl create secret generic temir-proxy-secrets -n $NAMESPACE \
  --from-literal=INTERNAL_API_TOKEN="your-internal-token"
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
    enabled: true
```

---

## Scaling Guidelines

### API Service

- **Baseline**: 3 replicas
- **Scale trigger**: CPU > 70%
- **Max replicas**: 20

### Temporal Worker

- **Baseline**: 5 replicas
- **Scale trigger**: CPU > 60%
- **Max replicas**: 50
- **Note**: Slow scale-down to avoid killing active workflows

### Web

- **Baseline**: 3 replicas
- **Scale trigger**: CPU > 70%
- **Max replicas**: 15

---

## Cost Estimate (Hetzner Cloud)

### Staging (~€50/month)

| Resource      | Spec | Qty | Cost   |
| ------------- | ---- | --- | ------ |
| Control Plane | CX21 | 1   | €4.35  |
| Workers       | CX31 | 2   | €15.30 |
| Database      | CX41 | 1   | €14.76 |
| Load Balancer | LB11 | 1   | €5.47  |
| Storage Box   | BX10 | 1   | €3.81  |

### Production (~€200/month)

| Resource           | Spec | Qty | Cost   |
| ------------------ | ---- | --- | ------ |
| Control Plane      | CX21 | 3   | €13.05 |
| Workers            | CX41 | 4   | €59.04 |
| Database (Control) | CX51 | 1   | €35.70 |
| Database (Ledger)  | CX51 | 1   | €35.70 |
| Load Balancer      | LB21 | 1   | €10.93 |
| Storage Box        | BX20 | 1   | €7.01  |
| Floating IPs       | IPv4 | 2   | €7.14  |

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
