#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
Usage: flyway-migrate.sh --db-url <postgres|jdbc url> --locations <path> [--connect-retries <n>] [--baseline-on-migrate <true|false>]

Examples:
  flyway-migrate.sh --db-url "$CONTROL_DB_URL" --locations db/migrations/control
  flyway-migrate.sh --db-url "jdbc:postgresql://localhost:5432/db" --locations db/migrations/control
EOF
}

db_url=''
locations=''
connect_retries='10'
baseline_on_migrate='true'

while [[ $# -gt 0 ]]; do
  case "$1" in
    --db-url)
      db_url="${2:-}"
      shift 2
      ;;
    --locations)
      locations="${2:-}"
      shift 2
      ;;
    --connect-retries)
      connect_retries="${2:-}"
      shift 2
      ;;
    --baseline-on-migrate)
      baseline_on_migrate="${2:-}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage
      exit 2
      ;;
  esac
done

if [[ -z "$db_url" || -z "$locations" ]]; then
  usage
  exit 2
fi

urldecode() {
  local encoded="${1//+/ }"
  printf '%b' "${encoded//%/\\x}"
}

parse_postgres_url() {
  local raw_url="$1"
  local without_scheme="${raw_url#postgres://}"
  without_scheme="${without_scheme#postgresql://}"

  local authority="${without_scheme%%/*}"
  if [[ -z "$authority" || "$authority" == "$without_scheme" ]]; then
    echo "Invalid postgres URL (missing database name): $raw_url" >&2
    exit 2
  fi

  local path_and_query="${without_scheme#*/}"
  local userinfo=''
  local hostport="$authority"

  if [[ "$authority" == *@* ]]; then
    userinfo="${authority%%@*}"
    hostport="${authority#*@}"
  fi

  local user=''
  local password=''
  if [[ -n "$userinfo" ]]; then
    if [[ "$userinfo" == *:* ]]; then
      user="$(urldecode "${userinfo%%:*}")"
      password="$(urldecode "${userinfo#*:}")"
    else
      user="$(urldecode "$userinfo")"
      password=''
    fi
  fi

  local host=''
  local port=''
  if [[ "$hostport" == \[* ]]; then
    host="${hostport%%]*}]"
    local after="${hostport#*]}"
    if [[ "$after" == :* ]]; then
      port="${after#:}"
    fi
  else
    if [[ "$hostport" == *:* ]]; then
      host="${hostport%%:*}"
      port="${hostport#*:}"
    else
      host="$hostport"
      port=''
    fi
  fi

  host="$(urldecode "$host")"

  local dbname="$path_and_query"
  local query=''
  if [[ "$path_and_query" == *\?* ]]; then
    dbname="${path_and_query%%\?*}"
    query="${path_and_query#*\?}"
  fi

  dbname="$(urldecode "$dbname")"

  local jdbc_url="jdbc:postgresql://${host}"
  if [[ -n "$port" ]]; then
    jdbc_url="${jdbc_url}:${port}"
  fi
  jdbc_url="${jdbc_url}/${dbname}"
  if [[ -n "$query" ]]; then
    jdbc_url="${jdbc_url}?${query}"
  fi

  printf '%s\n' "$jdbc_url" "$user" "$password"
}

jdbc_url=''
flyway_user=''
flyway_password=''

if [[ "$db_url" == jdbc:* ]]; then
  jdbc_url="$db_url"
elif [[ "$db_url" == postgres://* || "$db_url" == postgresql://* ]]; then
  {
    IFS= read -r jdbc_url
    IFS= read -r flyway_user
    IFS= read -r flyway_password
  } < <(parse_postgres_url "$db_url")
else
  echo "Unsupported DB URL scheme (expected postgres://, postgresql://, or jdbc:*): $db_url" >&2
  exit 2
fi

if [[ "${GITHUB_ACTIONS:-}" == "true" ]]; then
  echo "::add-mask::$db_url"
  echo "::add-mask::$jdbc_url"
  if [[ -n "$flyway_user" ]]; then
    echo "::add-mask::$flyway_user"
  fi
  if [[ -n "$flyway_password" ]]; then
    echo "::add-mask::$flyway_password"
  fi
fi

location_arg="$locations"
if [[ "$location_arg" != filesystem:* ]]; then
  location_arg="filesystem:${location_arg}"
fi

flyway_args=(
  "-url=$jdbc_url"
  "-locations=$location_arg"
  "-connectRetries=$connect_retries"
)

if [[ "$baseline_on_migrate" == "true" ]]; then
  flyway_args+=("-baselineOnMigrate=true")
fi

if [[ -n "$flyway_user" ]]; then
  flyway_args+=("-user=$flyway_user")
fi
if [[ -n "$flyway_password" ]]; then
  flyway_args+=("-password=$flyway_password")
fi

flyway "${flyway_args[@]}" migrate
