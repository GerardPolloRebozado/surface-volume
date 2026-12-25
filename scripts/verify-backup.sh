#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND="$REPO_ROOT/packages/backend-nestjs"
OUT="${LOG_DIR:-/tmp/opencode}/sys-backup"
PG_PORT="${SYSBACKUP_PG_PORT:-55434}"
PG_NAME="${SYSBACKUP_PG_NAME:-sysbackup-postgres}"
BACKUP_DIR="$OUT/backups"
MARK="SYSBACKUP_PROBE_$(openssl rand -hex 8)"
PLAINTEXT="SYSBACKUP_TOKEN_$(openssl rand -hex 12)"

rm -rf "$OUT"
mkdir -p "$OUT" "$BACKUP_DIR"
FAILED=0

cleanup() {
  docker rm -f "$PG_NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

check() {
  if [ "$2" = "$3" ]; then
    echo "PASS  $1 ($2)"
  else
    echo "FAIL  $1 (got $2, expected $3)"
    FAILED=1
  fi
}

psql_q() {
  docker exec "$PG_NAME" psql -U postgres -d surface_volume -At -c "$1"
}

echo "=== setup: throwaway postgres and migrations ==="
docker rm -f "$PG_NAME" >/dev/null 2>&1 || true
docker run -d --name "$PG_NAME" -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=surface_volume \
  -p "127.0.0.1:$PG_PORT:5432" postgres:16-alpine >/dev/null
for _ in $(seq 1 60); do
  docker exec "$PG_NAME" pg_isready -U postgres -d surface_volume >/dev/null 2>&1 && break
  sleep 1
done
sleep 2

export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:$PG_PORT/surface_volume?schema=public"
if ! (cd "$BACKEND" && pnpm exec prisma migrate deploy --config prisma.config.ts >"$OUT/migrate.log" 2>&1); then
  cat "$OUT/migrate.log" >&2
  exit 1
fi

echo "=== seed marker row and ciphertext connection ==="
psql_q "insert into users (id, email, username, status, updated_at)
        values ('01900000-0000-7000-8000-000000000001', 'backup-probe@example.com', 'backupprobe', 'active', now());" \
  >/dev/null
psql_q "insert into connections (
          id, user_id, app_id, display_name, auth_type, credentials_enc, key_version, updated_at
        ) values (
          '01900000-0000-7000-8000-000000000002',
          '01900000-0000-7000-8000-000000000001',
          'mastodon',
          'backup-probe',
          'oauth2',
          decode('$(openssl rand -hex 48)', 'hex'),
          1,
          now()
        );" >/dev/null
psql_q "create table sys_backup_probe (marker text not null);" >/dev/null
psql_q "insert into sys_backup_probe (marker) values ('$MARK');" >/dev/null

echo "=== dump ==="
dump_path="$(
  PG_CONTAINER="$PG_NAME" BACKUP_DIR="$BACKUP_DIR" POSTGRES_PASSWORD=postgres \
    bash "$SCRIPT_DIR/backup.sh"
)"
check "dump file exists" "$( [ -f "$dump_path" ] && echo yes || echo no )" yes
check "dump name is timestamped" \
  "$(basename "$dump_path" | grep -Ec '^surface_volume-[0-9]{8}T[0-9]{6}Z\.dump$')" 1

echo "=== connections dump does not contain the planted plaintext token ==="
docker exec "$PG_NAME" pg_dump -U postgres -d surface_volume --data-only -t connections \
  > "$OUT/connections.sql"
check "plaintext token in connections dump" \
  "$(grep -c -F -- "$PLAINTEXT" "$OUT/connections.sql" || true)" 0
check "plaintext token in custom dump" \
  "$(grep -a -c -F -- "$PLAINTEXT" "$dump_path" || true)" 0

echo "=== destroy data ==="
docker exec "$PG_NAME" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'surface_volume' and pid <> pg_backend_pid();" \
  >/dev/null
docker exec "$PG_NAME" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c "drop database surface_volume;" >/dev/null
docker exec "$PG_NAME" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c "create database surface_volume;" >/dev/null
gone="$(docker exec "$PG_NAME" psql -U postgres -d surface_volume -At -c "select count(*) from pg_tables where tablename = 'users';" || true)"
check "users table gone after drop" "$gone" 0

echo "=== restore ==="
PG_CONTAINER="$PG_NAME" RESTORE_STOP_APP=0 RESTORE_START_APP=0 RESTORE_WAIT_HEALTH=0 \
  POSTGRES_PASSWORD=postgres bash "$SCRIPT_DIR/restore.sh" "$dump_path" >"$OUT/restore.log"

check "marker restored" "$(psql_q "select marker from sys_backup_probe;")" "$MARK"
check "user restored" "$(psql_q "select email from users where username = 'backupprobe';")" "backup-probe@example.com"
check "connection ciphertext restored" \
  "$(psql_q "select length(credentials_enc) > 0 from connections where display_name = 'backup-probe';")" t

if [ "$FAILED" -ne 0 ]; then
  echo "verify-backup failed; logs in $OUT" >&2
  exit 1
fi

echo "verify-backup passed; logs in $OUT"
