#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
apply-k8s-secrets.sh

Creates/updates the Kubernetes secrets expected by the Temir Helm chart, using a
directory of env files and optional file-backed secret keys (PEM, etc).

Usage:
  scripts/deploy/apply-k8s-secrets.sh --namespace <ns> --secrets-dir <dir> [--context <kube-context>]
  scripts/deploy/apply-k8s-secrets.sh --namespace <ns> --secrets-dir <dir> --only <secret1,secret2> [--skip-missing]

Directory convention:
  <dir>/
    temir-api-secrets.env
    temir-api-secrets.files
    temir-database-secrets.env
    ...

Where:
  *.env   contains KEY=VALUE lines (no "export", no shell)
  *.files contains KEY=relative/path lines (file content is stored as the secret value)

Example:
  # <dir>/temir-api-secrets.env
  INTERNAL_API_TOKEN=...
  CLERK_SECRET_KEY=...

  # <dir>/temir-api-secrets.files
  RUN_TOKEN_PRIVATE_KEY=run-token-private.pem
  RECEIPT_SIGNING_PRIVATE_KEY=receipt-signing-private.pem
EOF
}

NAMESPACE=""
SECRETS_DIR=""
KUBE_CONTEXT=""
ONLY_SECRETS_RAW=""
SKIP_MISSING="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --namespace)
      NAMESPACE="${2:-}"
      shift 2
      ;;
    --secrets-dir)
      SECRETS_DIR="${2:-}"
      shift 2
      ;;
    --context)
      KUBE_CONTEXT="${2:-}"
      shift 2
      ;;
    --only)
      ONLY_SECRETS_RAW="${2:-}"
      shift 2
      ;;
    --skip-missing)
      SKIP_MISSING="true"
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

if [[ -z "$NAMESPACE" || -z "$SECRETS_DIR" ]]; then
  usage >&2
  exit 2
fi

if [[ ! -d "$SECRETS_DIR" ]]; then
  echo "Secrets dir not found: $SECRETS_DIR" >&2
  exit 2
fi

KUBECTL=(kubectl)
if [[ -n "$KUBE_CONTEXT" ]]; then
  KUBECTL+=(--context "$KUBE_CONTEXT")
fi

DEFAULT_SECRETS=(
  temir-api-secrets
  temir-database-secrets
  temir-external-secrets
  temir-web-secrets
  temir-temporal-worker-secrets
  temir-host-agent-secrets
  temir-proxy-secrets
  temir-mcp-gateway-secrets
)

SECRETS=()
if [[ -n "$ONLY_SECRETS_RAW" ]]; then
  IFS=',' read -r -a parsed <<<"$ONLY_SECRETS_RAW"
  for s in "${parsed[@]}"; do
    s="$(echo "$s" | xargs)"
    [[ -z "$s" ]] && continue
    SECRETS+=("$s")
  done
  if [[ ${#SECRETS[@]} -eq 0 ]]; then
    echo "--only provided but no secret names were parsed." >&2
    exit 2
  fi
else
  SECRETS=("${DEFAULT_SECRETS[@]}")
fi

missing=()
for secret in "${SECRETS[@]}"; do
  env_file="$SECRETS_DIR/$secret.env"
  files_map="$SECRETS_DIR/$secret.files"

  if [[ ! -f "$env_file" && ! -f "$files_map" ]]; then
    if [[ "$SKIP_MISSING" == "true" ]]; then
      echo "Skipping secret (no definition files found): $secret" >&2
      continue
    fi
    missing+=("$secret (expected $env_file and/or $files_map)")
    continue
  fi
done

if [[ ${#missing[@]} -gt 0 ]]; then
  echo "Missing secret definitions:" >&2
  for m in "${missing[@]}"; do
    echo "  - $m" >&2
  done
  exit 2
fi

echo "Ensuring namespace exists: $NAMESPACE"
"${KUBECTL[@]}" create namespace "$NAMESPACE" --dry-run=client -o yaml | "${KUBECTL[@]}" apply -f -

for secret in "${SECRETS[@]}"; do
  env_file="$SECRETS_DIR/$secret.env"
  files_map="$SECRETS_DIR/$secret.files"

  if [[ "$SKIP_MISSING" == "true" && ! -f "$env_file" && ! -f "$files_map" ]]; then
    continue
  fi

  echo "Applying secret: $secret"

  create_cmd=("${KUBECTL[@]}" -n "$NAMESPACE" create secret generic "$secret" --dry-run=client -o yaml)

  if [[ -f "$env_file" ]]; then
    create_cmd+=(--from-env-file="$env_file")
  fi

  if [[ -f "$files_map" ]]; then
    while IFS= read -r line || [[ -n "$line" ]]; do
      [[ -z "$line" ]] && continue
      [[ "$line" =~ ^[[:space:]]*# ]] && continue

      if [[ "$line" != *=* ]]; then
        echo "Invalid line in $files_map (expected KEY=PATH): $line" >&2
        exit 2
      fi

      key="${line%%=*}"
      rel_path="${line#*=}"

      if [[ -z "$key" || -z "$rel_path" ]]; then
        echo "Invalid line in $files_map (expected KEY=PATH): $line" >&2
        exit 2
      fi

      file_path="$SECRETS_DIR/$rel_path"
      if [[ ! -f "$file_path" ]]; then
        echo "Missing file for $secret key $key: $file_path" >&2
        exit 2
      fi

      create_cmd+=(--from-file="$key=$file_path")
    done < "$files_map"
  fi

  "${create_cmd[@]}" | "${KUBECTL[@]}" apply -f -
done

echo "Done."
