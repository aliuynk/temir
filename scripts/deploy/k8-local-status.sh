#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE="${K8_LOCAL_ENV_FILE:-.tmp/k8-local.env}"
if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

NAMESPACE="${K8_LOCAL_NAMESPACE:-temir-local}"
RUNNERS_NAMESPACE="${K8_LOCAL_RUNNERS_NAMESPACE:-temir-runners}"

echo "Context: $(kubectl config current-context)"
echo ""

echo "Nodes:"
kubectl get nodes -o wide --show-labels
echo ""

echo "Namespaces:"
kubectl get ns | grep -E "^(NAME|temir-|ingress-nginx|cert-manager|flux-system)" || true
echo ""

echo "Platform pods ($NAMESPACE):"
kubectl get pods -n "$NAMESPACE" -o wide || true
echo ""

echo "Runner pods ($RUNNERS_NAMESPACE):"
kubectl get pods -n "$RUNNERS_NAMESPACE" -o wide || true
echo ""

echo "Ingress ($NAMESPACE):"
kubectl get ingress -n "$NAMESPACE" || true
