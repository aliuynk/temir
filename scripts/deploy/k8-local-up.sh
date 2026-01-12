#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
k8-local-up.sh

Creates/starts a 2-node local K3s cluster via k3d and installs ingress-nginx.
Also labels/taints nodes to enforce Temir runner isolation:
- system node: temir.nodepool=system
- runner node: temir.nodepool=runners + temir.nodepool=runners:NoSchedule

Usage:
  scripts/deploy/k8-local-up.sh [--cluster <name>] [--http-port <port>] [--https-port <port>]

Environment (optional):
  K8_LOCAL_ENV_FILE=.tmp/k8-local.env

Notes:
- This script is idempotent.
- It requires: k3d, kubectl, helm
EOF
}

CLUSTER_NAME=""
HTTP_PORT=""
HTTPS_PORT=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --cluster)
      CLUSTER_NAME="${2:-}"
      shift 2
      ;;
    --http-port)
      HTTP_PORT="${2:-}"
      shift 2
      ;;
    --https-port)
      HTTPS_PORT="${2:-}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

for bin in k3d kubectl helm; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Missing required binary: $bin" >&2
    exit 1
  fi
done

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE="${K8_LOCAL_ENV_FILE:-.tmp/k8-local.env}"
if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

CLUSTER_NAME="${CLUSTER_NAME:-${K8_LOCAL_CLUSTER_NAME:-temir-local}}"
HTTP_PORT="${HTTP_PORT:-${K8_LOCAL_HTTP_PORT:-80}}"
HTTPS_PORT="${HTTPS_PORT:-${K8_LOCAL_HTTPS_PORT:-443}}"

kube_context="k3d-${CLUSTER_NAME}"

cluster_exists="false"
if k3d cluster list --no-headers 2>/dev/null | awk '{print $1}' | grep -qx "$CLUSTER_NAME"; then
  cluster_exists="true"
fi

if [[ "$cluster_exists" == "false" ]]; then
  echo "Creating k3d cluster: $CLUSTER_NAME"
  k3d cluster create "$CLUSTER_NAME" \
    --servers 1 \
    --agents 1 \
    --k3s-arg '--disable=traefik@server:0' \
    -p "${HTTP_PORT}:80@loadbalancer" \
    -p "${HTTPS_PORT}:443@loadbalancer" \
    --wait
else
  echo "Starting k3d cluster: $CLUSTER_NAME"
  k3d cluster start "$CLUSTER_NAME" >/dev/null
fi

echo "Using kubectl context: $kube_context"
kubectl config use-context "$kube_context" >/dev/null

echo "Installing/upgrading ingress-nginx"
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx >/dev/null 2>&1 || true
helm repo update >/dev/null

helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  -n ingress-nginx \
  --create-namespace \
  --set controller.ingressClassResource.name=nginx \
  --set controller.ingressClass=nginx

kubectl -n ingress-nginx rollout status deploy/ingress-nginx-controller --timeout=5m

system_node="${K8_LOCAL_SYSTEM_NODE:-k3d-${CLUSTER_NAME}-server-0}"
runner_node="${K8_LOCAL_RUNNER_NODE:-k3d-${CLUSTER_NAME}-agent-0}"

if ! kubectl get node "$system_node" >/dev/null 2>&1; then
  echo "System node not found: $system_node" >&2
  echo "Available nodes:" >&2
  kubectl get nodes -o wide >&2
  exit 1
fi

if ! kubectl get node "$runner_node" >/dev/null 2>&1; then
  echo "Runner node not found: $runner_node" >&2
  echo "Available nodes:" >&2
  kubectl get nodes -o wide >&2
  exit 1
fi

echo "Labeling system node: $system_node (temir.nodepool=system)"
kubectl label node "$system_node" temir.nodepool=system --overwrite

echo "Labeling/tainting runner node: $runner_node"
bash scripts/deploy/label-runner-node.sh --node "$runner_node"

echo ""
echo "Cluster ready."
echo "Nodes:"
kubectl get nodes -o wide
echo ""
echo "Reminder: add to /etc/hosts if you use local ingress hosts:"
echo "  127.0.0.1 ${K8_LOCAL_API_HOST:-api.temir.local}"
echo "  127.0.0.1 ${K8_LOCAL_WEB_HOST:-console.temir.local}"

