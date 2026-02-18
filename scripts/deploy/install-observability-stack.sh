#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
install-observability-stack.sh

Installs a lightweight observability baseline in Kubernetes:
  - Tempo (trace storage/query)
  - OpenTelemetry Collector (OTLP ingest -> Tempo export)
  - Grafana (Tempo datasource + run-correlation dashboard)

Usage:
  scripts/deploy/install-observability-stack.sh [--namespace observability] [--context <kube-context>]
EOF
}

NAMESPACE="observability"
KUBE_CONTEXT=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --namespace)
      NAMESPACE="${2:-}"
      shift 2
      ;;
    --context)
      KUBE_CONTEXT="${2:-}"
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

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
OBS_DIR="$REPO_ROOT/infra/observability"

for required in \
  "$OBS_DIR/tempo-values.yaml" \
  "$OBS_DIR/otel-collector-values.yaml" \
  "$OBS_DIR/grafana-values.yaml"; do
  if [[ ! -f "$required" ]]; then
    echo "Missing required file: $required" >&2
    exit 2
  fi
done

HELM=(helm)
KUBECTL=(kubectl)
if [[ -n "$KUBE_CONTEXT" ]]; then
  HELM+=(--kube-context "$KUBE_CONTEXT")
  KUBECTL+=(--context "$KUBE_CONTEXT")
fi

echo "Ensuring namespace exists: $NAMESPACE"
"${KUBECTL[@]}" create namespace "$NAMESPACE" --dry-run=client -o yaml | "${KUBECTL[@]}" apply -f -

echo "Adding/updating Helm repos"
"${HELM[@]}" repo add grafana https://grafana.github.io/helm-charts >/dev/null
"${HELM[@]}" repo add open-telemetry https://open-telemetry.github.io/opentelemetry-helm-charts >/dev/null
"${HELM[@]}" repo update >/dev/null

echo "Deploying Tempo"
"${HELM[@]}" upgrade --install tempo grafana/tempo \
  --namespace "$NAMESPACE" \
  --values "$OBS_DIR/tempo-values.yaml" \
  --wait --timeout 10m

echo "Deploying OpenTelemetry Collector"
"${HELM[@]}" upgrade --install temir-otel-collector open-telemetry/opentelemetry-collector \
  --namespace "$NAMESPACE" \
  --values "$OBS_DIR/otel-collector-values.yaml" \
  --wait --timeout 10m

echo "Deploying Grafana"
"${HELM[@]}" upgrade --install observability-grafana grafana/grafana \
  --namespace "$NAMESPACE" \
  --values "$OBS_DIR/grafana-values.yaml" \
  --wait --timeout 10m

echo ""
echo "Observability stack installed."
echo ""
echo "Grafana admin password:"
echo "  ${KUBECTL[*]} -n $NAMESPACE get secret observability-grafana -o jsonpath='{.data.admin-password}' | base64 -d && echo"
echo ""
echo "Grafana port-forward:"
echo "  ${KUBECTL[*]} -n $NAMESPACE port-forward svc/observability-grafana 3001:80"
echo ""
echo "OTLP endpoint for apps:"
echo "  http://temir-otel-collector.${NAMESPACE}.svc.cluster.local:4318"
