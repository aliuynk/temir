#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
k8-local-down.sh

Stops or deletes the local k3d cluster used for Temir.

Usage:
  scripts/deploy/k8-local-down.sh [--cluster <name>]
  scripts/deploy/k8-local-down.sh --destroy [--cluster <name>]

Environment (optional):
  K8_LOCAL_ENV_FILE=.tmp/k8-local.env
EOF
}

CLUSTER_NAME=""
DESTROY="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --cluster)
      CLUSTER_NAME="${2:-}"
      shift 2
      ;;
    --destroy)
      DESTROY="true"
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

if ! command -v k3d >/dev/null 2>&1; then
  echo "Missing required binary: k3d" >&2
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE="${K8_LOCAL_ENV_FILE:-.tmp/k8-local.env}"
if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

CLUSTER_NAME="${CLUSTER_NAME:-${K8_LOCAL_CLUSTER_NAME:-temir-local}}"

if [[ "$DESTROY" == "true" ]]; then
  echo "Deleting k3d cluster: $CLUSTER_NAME"
  k3d cluster delete "$CLUSTER_NAME"
  exit 0
fi

echo "Stopping k3d cluster: $CLUSTER_NAME"
k3d cluster stop "$CLUSTER_NAME"

