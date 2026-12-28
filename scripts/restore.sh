#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
DATASTORES_COMPOSE="$REPO_ROOT/deploy/datastores/docker-compose.yml"
APP_COMPOSE="$REPO_ROOT/deploy/app/docker-compose.yml"
RESTORE_STOP_APP="${RESTORE_STOP_APP:-1}"
RESTORE_START_APP="${RESTORE_START_APP:-1}"
RESTORE_WAIT_HEALTH="${RESTORE_WAIT_HEALTH:-1}"
HEALTH_URL="${HEALTH_URL:-http://localhost:8080/health}"

if [ "${1:-}" = "" ]; then
  echo "usage: bash scripts/restore.sh <dump-file>" >&2
  exit 1
fi

dump="$1"
if [ ! -f "$dump" ]; then
  echo "dump file not found: $dump" >&2
  exit 1
fi
dump="$(cd "$(dirname "$dump")" && pwd)/$(basename "$dump")"

env_from_file() {
  local key="$1"
  local fallback="$2"
  if [ -n "${!key:-}" ]; then
    printf '%s' "${!key}"
    return
  fi
  if [ -f "$REPO_ROOT/.env" ]; then
    local line
    line="$(grep -E "^${key}=" "$REPO_ROOT/.env" | tail -n 1 || true)"
    if [ -n "$line" ]; then
      printf '%s' "${line#*=}" | sed 's/^"//; s/"$//'
      return
    fi
  fi
  printf '%s' "$fallback"
}

POSTGRES_USER="$(env_from_file POSTGRES_USER postgres)"
POSTGRES_PASSWORD="$(env_from_file POSTGRES_PASSWORD postgres)"
POSTGRES_DB="$(env_from_file POSTGRES_DB surface_volume)"

wait_for_postgres() {
  local i
  for i in $(seq 1 60); do
    if [ -n "${PG_CONTAINER:-}" ]; then
      if docker exec "$PG_CONTAINER" pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; then
        return 0
      fi
    elif docker compose -f "$DATASTORES_COMPOSE" exec -T postgres \
      pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "postgres did not become ready" >&2
  exit 1
}

ensure_postgres() {
  if [ -n "${PG_CONTAINER:-}" ]; then
    wait_for_postgres
    return 0
  fi
  docker network inspect surface-net >/dev/null 2>&1 || docker network create surface-net >/dev/null
  docker compose -f "$DATASTORES_COMPOSE" up -d postgres redis
  wait_for_postgres
}

app_compose_running() {
  docker compose -f "$APP_COMPOSE" ps --status running --services 2>/dev/null | grep -q .
}

ensure_postgres

stopped_app=0
if [ "$RESTORE_STOP_APP" = "1" ] && app_compose_running; then
  docker compose -f "$APP_COMPOSE" stop
  stopped_app=1
fi

remote_dump="/tmp/surface-restore.dump"
if [ -n "${PG_CONTAINER:-}" ]; then
  docker cp "$dump" "$PG_CONTAINER:$remote_dump"
  set +e
  docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" "$PG_CONTAINER" \
    pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --no-acl "$remote_dump"
  restore_status=$?
  set -e
  docker exec "$PG_CONTAINER" rm -f "$remote_dump"
else
  docker compose -f "$DATASTORES_COMPOSE" cp "$dump" "postgres:$remote_dump"
  set +e
  docker compose -f "$DATASTORES_COMPOSE" exec -T -e PGPASSWORD="$POSTGRES_PASSWORD" postgres \
    pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --no-acl "$remote_dump"
  restore_status=$?
  set -e
  docker compose -f "$DATASTORES_COMPOSE" exec -T postgres rm -f "$remote_dump"
fi

if [ "$restore_status" -gt 1 ]; then
  echo "pg_restore failed with status $restore_status" >&2
  exit "$restore_status"
fi

if [ "$RESTORE_START_APP" = "1" ] && { [ "$stopped_app" = "1" ] || [ "$RESTORE_WAIT_HEALTH" = "1" ]; }; then
  docker compose -f "$APP_COMPOSE" up -d
fi

if [ "$RESTORE_WAIT_HEALTH" = "1" ]; then
  for _ in $(seq 1 60); do
    if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
      echo "restored $dump"
      exit 0
    fi
    sleep 1
  done
  echo "restore finished but $HEALTH_URL did not become healthy" >&2
  exit 1
fi

echo "restored $dump"
