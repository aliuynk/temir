# Deployment: Single-Node (K3s)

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

## 1. Provision Server

Create an **x86_64** server with Ubuntu 24.04 LTS (current recommendation: **CPX42**):

```bash
# Via Hetzner Cloud Console or CLI
hcloud server create \
  --name temir-mvp \
  --type cpx42 \
  --image ubuntu-24.04 \
  --location fsn1 \
  --ssh-key your-key
```

### Firewall Rules

Allow: `22/tcp` (SSH), `80/tcp`, `443/tcp`, `6443/tcp` (K8s API from your IP only)

---

## 2. Install K3s

SSH into the server and install K3s (disable Traefik, we use ingress-nginx):

```bash
curl -sfL https://get.k3s.io | INSTALL_K3S_EXEC="server --disable traefik" sh -
```

Get kubeconfig:

```bash
sudo cat /etc/rancher/k3s/k3s.yaml
# Copy to local machine, replace 127.0.0.1 with server public IP
```

Verify:

```bash
kubectl get nodes
# NAME         STATUS   ROLES                  AGE   VERSION
# temir-mvp    Ready    control-plane,master   1m    v1.29.x
```

---

## 3. Install Cluster Add-ons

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

## 4. Configure DNS

Point your domains to the server's public IP:

- `api.temir.ai` → Server IP
- `console.temir.ai` → Server IP

---

## 5. Create Kubernetes Secrets

```bash
NAMESPACE=temir-production
kubectl create namespace $NAMESPACE

# Database secrets
kubectl -n $NAMESPACE create secret generic temir-database-secrets \
  --from-literal=CONTROL_DB_URL='postgres://...' \
  --from-literal=LEDGER_DB_URL='postgres://...'

# API secrets
kubectl -n $NAMESPACE create secret generic temir-api-secrets \
  --from-literal=RUN_TOKEN_PRIVATE_KEY="$(cat run-token.pem)" \
  --from-literal=INTERNAL_API_TOKEN='your-internal-token' \
  --from-literal=CLERK_SECRET_KEY='sk_live_xxx'

# External service secrets
kubectl -n $NAMESPACE create secret generic temir-external-secrets \
  --from-literal=STRIPE_SECRET_KEY='sk_live_xxx' \
  --from-literal=STRIPE_WEBHOOK_SECRET='whsec_xxx' \
  --from-literal=SLACK_CLIENT_SECRET='xxx' \
  --from-literal=SLACK_SIGNING_SECRET='xxx' \
  --from-literal=S3_ACCESS_KEY_ID='xxx' \
  --from-literal=S3_SECRET_ACCESS_KEY='xxx' \
  --from-literal=REDIS_URL='rediss://default:xxx@xxx.upstash.io:6379'

# Web secrets (server + public)
kubectl -n $NAMESPACE create secret generic temir-web-secrets \
  --from-literal=NEXT_PUBLIC_ROOT_DOMAIN='temir.ai' \
  --from-literal=NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY='pk_live_xxx' \
  --from-literal=NEXT_PUBLIC_SENTRY_DSN='' \
  --from-literal=CLERK_SECRET_KEY='sk_live_xxx'
# Root domain should be the apex (e.g. temir.ai), not console.temir.ai

# Temporal worker secrets
kubectl -n $NAMESPACE create secret generic temir-temporal-worker-secrets \
  --from-literal=TEMPORAL_ADDRESS='namespace.account.tmprl.cloud:7233'

# Proxy secrets
kubectl -n $NAMESPACE create secret generic temir-proxy-secrets \
  --from-literal=INTERNAL_API_TOKEN='your-internal-token'

# MCP Gateway secrets (optional)
kubectl -n $NAMESPACE create secret generic temir-mcp-gateway-secrets \
  --from-literal=MCP_SHARED_SECRET=''
```

---

## 6. Deploy with Helm

```bash
cd /path/to/temir

helm upgrade --install temir-platform ./infra/helm \
  --namespace temir-production \
  --create-namespace \
  --values ./infra/helm/values-single-node.yaml \
  --set global.imageTag=$(git rev-parse HEAD) \
  --wait \
  --timeout 10m
```

> [!NOTE]
> If you deploy via GitHub Actions, set the GitHub Environment Variable
> `HELM_VALUES_FILE=values-single-node.yaml` for the **production** environment.
> This keeps the workflow aligned with single-node MVP until you move to runner separation.

Verify:

```bash
kubectl get pods -n temir-production
kubectl get pods -n temir-runners
kubectl get ingress -n temir-production
```

---

## 7. NetworkPolicy Note

> [!NOTE]
> NetworkPolicy enforcement depends on your CNI/policy controller. Default K3s + Flannel does **not** enforce NetworkPolicies. If you choose not to install a policy-capable CNI (e.g., Cilium/Calico), the policies are harmless but you lose isolation. For troubleshooting only, you can set `networkPolicies.enabled=false` in `values-single-node.yaml`.

---

## 8. Scaling Path

### Phase 2: Add Runner Node (2-node)

When runner load increases:

1. Create a CPX32 and join it to the cluster
2. Label and taint for runners:
   ```bash
   kubectl label node runner-1 temir.nodepool=runners
   kubectl taint node runner-1 temir.nodepool=runners:NoSchedule
   ```
3. Switch to `values-production.yaml` (includes runner nodeSelector/tolerations)
4. Redeploy

### Phase 3: HA Control Plane (3+ nodes)

1. Add control plane nodes with embedded etcd
2. Add Hetzner Load Balancer
3. Increase replicas (API: 2, Web: 2, Worker: 2)
4. Configure PodDisruptionBudgets

---

## Cost Estimate (MVP)

| Resource | Monthly |
|----------|---------|
| Hetzner CPX42 | ~€35 |
| Supabase Pro | ~$25 |
| Temporal Cloud | ~$25 |
| Upstash Redis | ~$10 |
| **Total** | **~€95–110/mo** |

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
- [Infrastructure Overview](../infra/README.md)
- [Environment Configuration](../environment-configuration.md)
