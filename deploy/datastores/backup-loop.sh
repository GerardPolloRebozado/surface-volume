#!/bin/sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
BACKUP_INTERVAL_SECONDS="${BACKUP_INTERVAL_SECONDS:-3600}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
POSTGRES_USER="${POSTGRES_USER:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-surface_volume}"
PGHOST="${PGHOST:-postgres}"
export PGPASSWORD="${PGPASSWORD:-${POSTGRES_PASSWORD:-postgres}}"

mkdir -p "$BACKUP_DIR"

while true; do
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  outfile="$BACKUP_DIR/${POSTGRES_DB}-${stamp}.dump"
  tmpfile="${outfile}.partial"
  pg_dump -h "$PGHOST" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "$tmpfile"
  mv "$tmpfile" "$outfile"
  echo "wrote $outfile"
  if [ "$BACKUP_RETENTION_DAYS" -gt 0 ]; then
    find "$BACKUP_DIR" -type f -name '*.dump' -mtime +"$((BACKUP_RETENTION_DAYS - 1))" -delete
  fi
  sleep "$BACKUP_INTERVAL_SECONDS"
done
