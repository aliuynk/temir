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
  scripts/deploy/install-observability-stack.sh [options]

Options:
  --namespace <name>                  Target namespace (default: observability)
  --context <kube-context>            kubectl/helm context override
  --grafana-host <fqdn>               Public Grafana host (enables ingress + TLS), e.g. grafana.temir.ai
  --grafana-tls-secret <name>         TLS secret for Grafana ingress (default: observability-grafana-tls)
  --grafana-cluster-issuer <name>     cert-manager ClusterIssuer (default: letsencrypt-prod)
  --grafana-auth <none|github>        Grafana auth mode when --grafana-host is set (default: github)
  --platform-namespace <name>         Namespace containing platform secrets (default: temir-production)
  --platform-external-secret <name>   Secret containing Grafana OAuth keys (default: temir-external-secrets)

GitHub auth expectations (in platform external secret):
  - GRAFANA_GITHUB_CLIENT_ID
  - GRAFANA_GITHUB_CLIENT_SECRET
  - GRAFANA_GITHUB_ALLOWED_ORGS
EOF
}

NAMESPACE="observability"
KUBE_CONTEXT=""
GRAFANA_HOST=""
GRAFANA_TLS_SECRET="observability-grafana-tls"
GRAFANA_CLUSTER_ISSUER="letsencrypt-prod"
GRAFANA_AUTH_MODE="github"
PLATFORM_NAMESPACE="temir-production"
PLATFORM_EXTERNAL_SECRET="temir-external-secrets"
GRAFANA_AUTH_SECRET_NAME="observability-grafana-auth"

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
    --grafana-host)
      GRAFANA_HOST="${2:-}"
      shift 2
      ;;
    --grafana-tls-secret)
      GRAFANA_TLS_SECRET="${2:-}"
      shift 2
      ;;
    --grafana-cluster-issuer)
      GRAFANA_CLUSTER_ISSUER="${2:-}"
      shift 2
      ;;
    --grafana-auth)
      GRAFANA_AUTH_MODE="${2:-}"
      shift 2
      ;;
    --platform-namespace)
      PLATFORM_NAMESPACE="${2:-}"
      shift 2
      ;;
    --platform-external-secret)
      PLATFORM_EXTERNAL_SECRET="${2:-}"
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

if [[ -n "$GRAFANA_HOST" ]]; then
  case "$GRAFANA_AUTH_MODE" in
    none|github)
      ;;
    *)
      echo "Invalid --grafana-auth: $GRAFANA_AUTH_MODE (expected: none|github)" >&2
      exit 2
      ;;
  esac
fi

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

decode_base64() {
  local payload="${1:-}"
  local decoded
  if [[ -z "$payload" ]]; then
    return 0
  fi
  if decoded="$(printf '%s' "$payload" | base64 --decode 2>/dev/null)"; then
    printf '%s' "$decoded"
    return 0
  fi
  if decoded="$(printf '%s' "$payload" | base64 -d 2>/dev/null)"; then
    printf '%s' "$decoded"
    return 0
  fi
  printf '%s' "$payload" | base64 -D
}

secret_key_from_cluster() {
  local namespace="$1"
  local secret_name="$2"
  local key="$3"
  local encoded

  encoded="$("${KUBECTL[@]}" -n "$namespace" get secret "$secret_name" -o "jsonpath={.data.${key}}" 2>/dev/null || true)"
  if [[ -z "$encoded" ]]; then
    return 1
  fi

  decode_base64 "$encoded"
}

sync_grafana_github_auth_secret() {
  local client_id client_secret allowed_orgs

  client_id="$(secret_key_from_cluster "$PLATFORM_NAMESPACE" "$PLATFORM_EXTERNAL_SECRET" "GRAFANA_GITHUB_CLIENT_ID" || true)"
  client_secret="$(secret_key_from_cluster "$PLATFORM_NAMESPACE" "$PLATFORM_EXTERNAL_SECRET" "GRAFANA_GITHUB_CLIENT_SECRET" || true)"
  allowed_orgs="$(secret_key_from_cluster "$PLATFORM_NAMESPACE" "$PLATFORM_EXTERNAL_SECRET" "GRAFANA_GITHUB_ALLOWED_ORGS" || true)"

  if [[ -z "$client_id" || -z "$client_secret" || -z "$allowed_orgs" ]]; then
    echo "GitHub Grafana auth requires the following keys in ${PLATFORM_NAMESPACE}/${PLATFORM_EXTERNAL_SECRET}:" >&2
    echo "  - GRAFANA_GITHUB_CLIENT_ID" >&2
    echo "  - GRAFANA_GITHUB_CLIENT_SECRET" >&2
    echo "  - GRAFANA_GITHUB_ALLOWED_ORGS" >&2
    exit 2
  fi

  "${KUBECTL[@]}" -n "$NAMESPACE" create secret generic "$GRAFANA_AUTH_SECRET_NAME" \
    --from-literal=GF_AUTH_GITHUB_CLIENT_ID="$client_id" \
    --from-literal=GF_AUTH_GITHUB_CLIENT_SECRET="$client_secret" \
    --from-literal=GF_AUTH_GITHUB_ALLOWED_ORGS="$allowed_orgs" \
    --dry-run=client -o yaml | "${KUBECTL[@]}" apply -f -
}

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

GRAFANA_ARGS=(
  --namespace "$NAMESPACE"
  --values "$OBS_DIR/grafana-values.yaml"
  --wait
  --timeout 10m
)

if [[ -n "$GRAFANA_HOST" ]]; then
  GRAFANA_ARGS+=(
    --set ingress.enabled=true
    --set-string ingress.ingressClassName=nginx
    --set-string ingress.annotations.cert-manager\\.io/cluster-issuer="$GRAFANA_CLUSTER_ISSUER"
    --set-string ingress.annotations.nginx\\.ingress\\.kubernetes\\.io/ssl-redirect=true
    --set-string ingress.annotations.nginx\\.ingress\\.kubernetes\\.io/proxy-read-timeout=600
    --set-string ingress.annotations.nginx\\.ingress\\.kubernetes\\.io/proxy-send-timeout=600
    --set-string ingress.annotations.nginx\\.ingress\\.kubernetes\\.io/proxy-buffer-size=8k
    --set-string ingress.hosts[0]="$GRAFANA_HOST"
    --set-string ingress.tls[0].secretName="$GRAFANA_TLS_SECRET"
    --set-string ingress.tls[0].hosts[0]="$GRAFANA_HOST"
    --set-string grafana\\.ini.server.domain="$GRAFANA_HOST"
    --set-string grafana\\.ini.server.root_url="https://${GRAFANA_HOST}"
    --set grafana\\.ini.server.enforce_domain=true
  )

  if [[ "$GRAFANA_AUTH_MODE" == "github" ]]; then
    echo "Syncing Grafana GitHub auth secret from ${PLATFORM_NAMESPACE}/${PLATFORM_EXTERNAL_SECRET}"
    sync_grafana_github_auth_secret
    GRAFANA_ARGS+=(
      --set grafana\\.ini.auth\\.github.enabled=true
      --set grafana\\.ini.auth.disable_login_form=true
    )
  fi
fi

echo "Deploying Grafana"
"${HELM[@]}" upgrade --install observability-grafana grafana/grafana \
  "${GRAFANA_ARGS[@]}"

echo ""
echo "Observability stack installed."
if [[ -n "$GRAFANA_HOST" ]]; then
  echo "Grafana URL:"
  echo "  https://${GRAFANA_HOST}"
  echo ""
  echo "Ingress/TLS checks:"
  echo "  ${KUBECTL[*]} -n $NAMESPACE get ingress"
  echo "  ${KUBECTL[*]} -n $NAMESPACE get certificate"
  echo ""
  if [[ "$GRAFANA_AUTH_MODE" == "github" ]]; then
    echo "Auth mode:"
    echo "  GitHub OAuth (org-allowlisted via GF_AUTH_GITHUB_ALLOWED_ORGS)"
    echo ""
    echo "GitHub OAuth callback URL:"
    echo "  https://${GRAFANA_HOST}/login/github"
  else
    echo "Auth mode:"
    echo "  Local Grafana login (not recommended for long-term production)"
    echo ""
    echo "Grafana admin password:"
    echo "  ${KUBECTL[*]} -n $NAMESPACE get secret observability-grafana -o jsonpath='{.data.admin-password}' | base64 -d && echo"
  fi
else
  echo ""
  echo "Grafana admin password:"
  echo "  ${KUBECTL[*]} -n $NAMESPACE get secret observability-grafana -o jsonpath='{.data.admin-password}' | base64 -d && echo"
  echo ""
  echo "Grafana port-forward:"
  echo "  ${KUBECTL[*]} -n $NAMESPACE port-forward svc/observability-grafana 3001:80"
fi
echo ""
echo "OTLP endpoint for apps:"
echo "  http://temir-otel-collector.${NAMESPACE}.svc.cluster.local:4318"
