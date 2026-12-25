#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/deploy/datastores/docker-compose.yml"
BACKUP_DIR="${BACKUP_DIR:-$REPO_ROOT/backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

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
BACKUP_RETENTION_DAYS="$(env_from_file BACKUP_RETENTION_DAYS "$BACKUP_RETENTION_DAYS")"

mkdir -p "$BACKUP_DIR"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
outfile="$BACKUP_DIR/${POSTGRES_DB}-${stamp}.dump"

dump() {
  if [ -n "${PG_CONTAINER:-}" ]; then
    docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" "$PG_CONTAINER" \
      pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc
  else
    docker compose -f "$COMPOSE_FILE" exec -T -e PGPASSWORD="$POSTGRES_PASSWORD" postgres \
      pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc
  fi
}

tmpfile="${outfile}.partial"
dump > "$tmpfile"
mv "$tmpfile" "$outfile"

if [ "$BACKUP_RETENTION_DAYS" -gt 0 ]; then
  find "$BACKUP_DIR" -type f -name '*.dump' -mtime +"$((BACKUP_RETENTION_DAYS - 1))" -delete
fi

echo "$outfile"
