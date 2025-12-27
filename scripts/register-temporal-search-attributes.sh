#!/usr/bin/env bash
# Register custom search attributes for Temir workflows.
#
# These attributes enable filtering and querying workflows by:
# - Run ID
# - Tenant ID
# - Helper ID
# - Surface (slack, api, console, etc.)
# - Install ID
#
# Prerequisites:
# - Temporal CLI installed (https://docs.temporal.io/cli)
# - Temporal server running
#
# Usage:
#   ./scripts/register-temporal-search-attributes.sh
#
# For local development with docker-compose:
#   TEMPORAL_ADDRESS=localhost:7233 ./scripts/register-temporal-search-attributes.sh

set -euo pipefail

TEMPORAL_ADDRESS="${TEMPORAL_ADDRESS:-localhost:7233}"
NAMESPACE="${TEMPORAL_NAMESPACE:-default}"

echo "Registering Temporal search attributes..."
echo "  Address: ${TEMPORAL_ADDRESS}"
echo "  Namespace: ${NAMESPACE}"
echo ""

# Function to register a search attribute if it doesn't exist
register_attribute() {
  local name="$1"
  local type="$2"
  
  echo -n "  Registering ${name} (${type})... "
  
  if temporal operator search-attribute list \
      --address "${TEMPORAL_ADDRESS}" \
      --namespace "${NAMESPACE}" 2>/dev/null | grep -q "\"${name}\""; then
    echo "already exists"
  else
    temporal operator search-attribute create \
      --address "${TEMPORAL_ADDRESS}" \
      --namespace "${NAMESPACE}" \
      --name "${name}" \
      --type "${type}" 2>/dev/null || true
    echo "created"
  fi
}

# Register Temir search attributes
# All use Keyword type for exact match queries
register_attribute "TemirRunId" "Keyword"
register_attribute "TemirTenantId" "Keyword"
register_attribute "TemirHelperId" "Keyword"
register_attribute "TemirSurface" "Keyword"
register_attribute "TemirInstallId" "Keyword"

echo ""
echo "Search attribute registration complete."
echo ""
echo "Example queries:"
echo "  temporal workflow list --query 'TemirTenantId = \"acme-corp\"'"
echo "  temporal workflow list --query 'TemirHelperId = \"invoice-helper\" AND TemirSurface = \"slack\"'"






