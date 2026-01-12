#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
label-runner-node.sh

Labels and taints a node so Temir L2 runner Jobs schedule only onto it.

Usage:
  scripts/deploy/label-runner-node.sh --node <node-name> [--context <kube-context>]
EOF
}

NODE_NAME=""
KUBE_CONTEXT=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --node)
      NODE_NAME="${2:-}"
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

if [[ -z "$NODE_NAME" ]]; then
  usage >&2
  exit 2
fi

KUBECTL=(kubectl)
if [[ -n "$KUBE_CONTEXT" ]]; then
  KUBECTL+=(--context "$KUBE_CONTEXT")
fi

echo "Labeling node $NODE_NAME: temir.nodepool=runners"
"${KUBECTL[@]}" label node "$NODE_NAME" temir.nodepool=runners --overwrite

echo "Tainting node $NODE_NAME: temir.nodepool=runners:NoSchedule"
"${KUBECTL[@]}" taint node "$NODE_NAME" temir.nodepool=runners:NoSchedule --overwrite

echo "Done."

