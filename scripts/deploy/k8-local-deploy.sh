#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
k8-local-deploy.sh

Builds local images, imports them into k3d, applies Kubernetes Secrets, and deploys the Temir Helm chart.

Usage:
  scripts/deploy/k8-local-deploy.sh
  scripts/deploy/k8-local-deploy.sh --image-tag <tag>
  scripts/deploy/k8-local-deploy.sh --skip-build        # deploy from registry (no local docker builds/import)
  scripts/deploy/k8-local-deploy.sh --skip-secrets      # do not apply secrets (assume already present)

Environment (optional):
  K8_LOCAL_ENV_FILE=.tmp/k8-local.env
  K8_LOCAL_VALUES_FILE=.tmp/helm/values-local.yaml
  K8_LOCAL_SECRETS_DIR=.tmp/secrets/k8s/local

Notes:
- The web image bakes NEXT_PUBLIC_* at build time (Dockerfile.web). This script reads:
    .tmp/secrets/k8s/local/temir-web-secrets.env
  and uses it for build args.
EOF
}

IMAGE_TAG=""
SKIP_BUILD="false"
SKIP_SECRETS="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --image-tag)
      IMAGE_TAG="${2:-}"
      shift 2
      ;;
    --skip-build)
      SKIP_BUILD="true"
      shift 1
      ;;
    --skip-secrets)
      SKIP_SECRETS="true"
      shift 1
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

for bin in kubectl helm; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Missing required binary: $bin" >&2
    exit 1
  fi
done

if [[ "$SKIP_BUILD" != "true" ]]; then
  for bin in docker k3d; do
    if ! command -v "$bin" >/dev/null 2>&1; then
      echo "Missing required binary: $bin" >&2
      exit 1
    fi
  done
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE="${K8_LOCAL_ENV_FILE:-.tmp/k8-local.env}"
VALUES_FILE="${K8_LOCAL_VALUES_FILE:-.tmp/helm/values-local.yaml}"
SECRETS_DIR="${K8_LOCAL_SECRETS_DIR:-.tmp/secrets/k8s/local}"

if [[ ! -f "$ENV_FILE" || ! -f "$VALUES_FILE" ]]; then
  echo "Local K8s config not found. Initializing..." >&2
  bash scripts/deploy/k8-local-init.sh
fi

# shellcheck disable=SC1090
source "$ENV_FILE"

release="${K8_LOCAL_RELEASE:-temir-platform}"
namespace="${K8_LOCAL_NAMESPACE:-temir-local}"
cluster="${K8_LOCAL_CLUSTER_NAME:-temir-local}"
image_registry="${K8_LOCAL_IMAGE_REGISTRY:-ghcr.io/temir}"
api_host="${K8_LOCAL_API_HOST:-api.temir.local}"
root_domain="${K8_LOCAL_ROOT_DOMAIN:-temir.local}"
tls_enabled="${K8_LOCAL_TLS_ENABLED:-false}"

scheme="http"
if [[ "$tls_enabled" == "true" ]]; then
  scheme="https"
fi

if [[ -z "$IMAGE_TAG" ]]; then
  git_sha="$(git rev-parse --short HEAD 2>/dev/null || echo nogit)"
  IMAGE_TAG="local-${git_sha}-$(date +%Y%m%d%H%M%S)"
fi

echo "Deploying Temir locally:"
echo "  cluster:    $cluster"
echo "  namespace:  $namespace"
echo "  release:    $release"
echo "  imageTag:   $IMAGE_TAG"
echo "  api host:   $api_host"
echo ""

# Ensure cluster exists + ingress + labels.
bash scripts/deploy/k8-local-up.sh --cluster "$cluster"

if [[ "$SKIP_BUILD" != "true" ]]; then
  echo "Building images..."

  docker build -f Dockerfile.api -t "${image_registry}/temir-api:${IMAGE_TAG}" .
  docker build -f Dockerfile.temporal-worker -t "${image_registry}/temir-temporal-worker:${IMAGE_TAG}" .
  docker build -f Dockerfile.http-proxy -t "${image_registry}/temir-http-proxy:${IMAGE_TAG}" .
  docker build -f Dockerfile.slack-proxy -t "${image_registry}/temir-slack-proxy:${IMAGE_TAG}" .

  web_secrets_env="${SECRETS_DIR}/temir-web-secrets.env"
  if [[ ! -f "$web_secrets_env" ]]; then
    echo "Missing web secrets env file: $web_secrets_env" >&2
    echo "Run: make k8-local-init (then fill Clerk keys) and re-run." >&2
    exit 1
  fi

  clerk_pk="$(grep -E '^NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=' "$web_secrets_env" | tail -n 1 | cut -d= -f2- || true)"
  sentry_dsn="$(grep -E '^NEXT_PUBLIC_SENTRY_DSN=' "$web_secrets_env" | tail -n 1 | cut -d= -f2- || true)"

  if [[ -z "$clerk_pk" ]]; then
    echo "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is required to build the web image." >&2
    echo "Set it in: $web_secrets_env" >&2
    exit 1
  fi

  docker build -f Dockerfile.web -t "${image_registry}/temir-web:${IMAGE_TAG}" \
    --build-arg NEXT_PUBLIC_API_BASE_URL="${scheme}://${api_host}" \
    --build-arg NEXT_PUBLIC_ROOT_DOMAIN="${root_domain}" \
    --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="${clerk_pk}" \
    --build-arg NEXT_PUBLIC_SENTRY_DSN="${sentry_dsn}" \
    .

  echo "Importing images into k3d..."
  k3d image import "${image_registry}/temir-api:${IMAGE_TAG}" -c "$cluster"
  k3d image import "${image_registry}/temir-temporal-worker:${IMAGE_TAG}" -c "$cluster"
  k3d image import "${image_registry}/temir-http-proxy:${IMAGE_TAG}" -c "$cluster"
  k3d image import "${image_registry}/temir-slack-proxy:${IMAGE_TAG}" -c "$cluster"
  k3d image import "${image_registry}/temir-web:${IMAGE_TAG}" -c "$cluster"
fi

if [[ "$SKIP_SECRETS" != "true" ]]; then
  echo "Applying Kubernetes secrets..."
  bash scripts/deploy/apply-k8s-secrets.sh \
    --namespace "$namespace" \
    --secrets-dir "$SECRETS_DIR" \
    --only "temir-api-secrets,temir-database-secrets,temir-external-secrets,temir-web-secrets,temir-temporal-worker-secrets,temir-proxy-secrets"
fi

echo "Deploying Helm chart..."
helm upgrade --install "$release" ./infra/helm \
  --namespace "$namespace" \
  --create-namespace \
  --values ./infra/helm/values.yaml \
  --values "$VALUES_FILE" \
  --set "global.imageTag=${IMAGE_TAG}" \
  --wait \
  --atomic

echo ""
echo "Deployed."
echo "Status:"
kubectl get pods -n "$namespace" -o wide
echo ""
echo "Ingress:"
kubectl get ingress -n "$namespace" || true
echo ""
echo "URLs (ensure /etc/hosts entries exist):"
echo "  API: ${scheme}://${api_host}/v1/health"
echo "  Web: ${scheme}://${K8_LOCAL_WEB_HOST:-console.temir.local}/"
