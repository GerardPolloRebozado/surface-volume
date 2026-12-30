#!/usr/bin/env bash
set -euo pipefail

# SEC-CRYPTO evidence: boots a throwaway Postgres + Redis, the real API and the
# Rust runner, stores a synthetic token, runs a workflow that uses it, then
# checks the database dump, the logs, the Redis payloads, key rotation, a
# one-byte tamper and a whole-blob swap between connection rows. Needs
# docker, pnpm, cargo and free ports (overridable below).
# Procedure and expected output: docs/security/encryption-at-rest.md.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND="$REPO_ROOT/packages/backend-nestjs"
RUNNER="$REPO_ROOT/packages/runner-rs"
OUT="${LOG_DIR:-/tmp/opencode}/sec-crypto"
PG_PORT="${SECCRYPTO_PG_PORT:-55433}"
REDIS_PORT="${SECCRYPTO_REDIS_PORT:-56380}"
API_PORT="${SECCRYPTO_API_PORT:-18080}"
INSTANCE="${SECCRYPTO_INSTANCE:-https://mastodon.social}"
PG_NAME=seccrypto-postgres
REDIS_NAME=seccrypto-redis

MARK="SECCRYPTO_PROBE_$(openssl rand -hex 8)"
MARK_HEX="$(printf '%s' "$MARK" | od -An -tx1 | tr -d ' \n')"
MARK_B64="$(printf '%s' "$MARK" | base64 | tr -d '\n=')"
KEY_V1="$(openssl rand -base64 32)"
KEY_V2="$(openssl rand -base64 32)"

rm -rf "$OUT"
mkdir -p "$OUT"
FAILED=0
API_PID=""
RUNNER_PID=""

cleanup() {
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
  [ -n "$RUNNER_PID" ] && kill "$RUNNER_PID" 2>/dev/null || true
  docker rm -f "$PG_NAME" "$REDIS_NAME" >/dev/null 2>&1 || true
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

count_marker() {
  local hits=0
  for needle in "$MARK" "$MARK_HEX" "$MARK_B64"; do
    hits=$((hits + $(cat "$@" | grep -c -i -F -- "$needle" || true)))
  done
  echo "$hits"
}

psql_q() {
  docker exec "$PG_NAME" psql -U postgres -d surface_volume -At -c "$1"
}

export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:$PG_PORT/surface_volume?schema=public"
export SECCRYPTO_MARK="$MARK"
export SECCRYPTO_API="http://127.0.0.1:$API_PORT"
export SECCRYPTO_INSTANCE="$INSTANCE"

use_keys() {
  export CONNECTION_KEY="$1" CONNECTION_KEY_VERSION="$2" CONNECTION_KEYS_PREVIOUS="${3:-}"
}

probe() {
  (cd "$BACKEND" && pnpm exec ts-node -P tsconfig.json --transpile-only scripts/crypto-probe.ts "$@")
}

start_api() {
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null && wait "$API_PID" 2>/dev/null || true
  (
    cd "$OUT"
    env -i PATH="$PATH" HOME="$HOME" NODE_ENV=production \
      PORT="$API_PORT" DATABASE_URL="$DATABASE_URL" \
      REDIS_HOST=127.0.0.1 REDIS_PORT="$REDIS_PORT" \
      JWT_SECRET="seccrypto-jwt-secret-at-least-32-bytes-long" \
      INTERNAL_SERVICE_TOKEN="seccrypto-internal-token" \
      CONNECTION_KEY="$CONNECTION_KEY" CONNECTION_KEY_VERSION="$CONNECTION_KEY_VERSION" \
      CONNECTION_KEYS_PREVIOUS="$CONNECTION_KEYS_PREVIOUS" \
      DISABLE_CRONS=1 OTEL_SERVICE_NAME=backend \
      OTEL_TRACES_EXPORTER=console OTEL_METRICS_EXPORTER=none OTEL_LOGS_EXPORTER=none \
      node -r "$BACKEND/dist/telemetry/instrumentation.js" "$BACKEND/dist/main.js"
  ) >> "$OUT/api.log" 2>&1 &
  API_PID=$!
  for _ in $(seq 1 60); do
    curl -sf "$SECCRYPTO_API/health" >/dev/null 2>&1 && return 0
    sleep 1
  done
  echo "API did not start; see $OUT/api.log" >&2
  exit 1
}

echo "=== setup: throwaway datastores, migrations, API and runner ==="
docker rm -f "$PG_NAME" "$REDIS_NAME" >/dev/null 2>&1 || true
docker run -d --name "$PG_NAME" -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=surface_volume \
  -p "127.0.0.1:$PG_PORT:5432" postgres:16-alpine >/dev/null
docker run -d --name "$REDIS_NAME" -p "127.0.0.1:$REDIS_PORT:6379" redis:7-alpine >/dev/null
for _ in $(seq 1 60); do
  docker exec "$PG_NAME" pg_isready -U postgres -d surface_volume >/dev/null 2>&1 && break
  sleep 1
done
sleep 2
(cd "$BACKEND" && pnpm exec prisma migrate deploy >"$OUT/migrate.log" 2>&1)
(cd "$BACKEND" && pnpm exec prisma generate >/dev/null 2>&1 && pnpm build >"$OUT/build.log" 2>&1)
(cd "$RUNNER" && cargo build --quiet 2>"$OUT/cargo.log")

use_keys "$KEY_V1" 1
start_api
(
  cd "$OUT"
  env -i PATH="$PATH" HOME="$HOME" RUST_LOG=debug \
    REDIS_URL="redis://127.0.0.1:$REDIS_PORT" API_BASE_URL="$SECCRYPTO_API" \
    INTERNAL_SERVICE_TOKEN="seccrypto-internal-token" RUNNER_ID=seccrypto-runner \
    OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:9 \
    "$RUNNER/target/debug/runner-rs" work
) > "$OUT/runner.log" 2>&1 &
RUNNER_PID=$!
echo "logs: $OUT"

echo
echo "=== 1. a synthetic token is stored the way POST /connections stores it ==="
probe seed

echo
echo "=== 2. a full AREA run uses it: API plans, runner calls $INSTANCE, provider answers 401 ==="
probe run | tee "$OUT/run-1.txt"
check "run 1 reached the provider and was rejected as auth_expired" \
  "$(grep -c 'step post failed auth_expired' "$OUT/run-1.txt" || true)" 1

echo
echo "=== 3. baseline: what a dump exposes when the same credential is stored in clear ==="
docker exec "$PG_NAME" pg_dump -U postgres -d surface_volume --data-only \
  -t seccrypto_baseline.connections > "$OUT/dump-baseline.sql" 2>"$OUT/pg_dump.err"
grep -F "$MARK" "$OUT/dump-baseline.sql" || true
check "marker visible in the unencrypted baseline dump" \
  "$( [ "$(count_marker "$OUT/dump-baseline.sql")" -gt 0 ] && echo yes || echo no)" yes

echo
echo "=== 4. protected: full data dump of the product schema after the run ==="
docker exec "$PG_NAME" pg_dump -U postgres -d surface_volume --data-only \
  -N seccrypto_baseline > "$OUT/dump-protected.sql" 2>>"$OUT/pg_dump.err"
psql_q "select id, app_id, key_version, length(credentials_enc) as bytes,
        encode(substring(credentials_enc from 1 for 12), 'hex') as iv,
        encode(substring(credentials_enc from 13 for 16), 'hex') as tag,
        encode(substring(credentials_enc from 29 for 24), 'hex') || '...' as ciphertext
        from connections" | tee "$OUT/ciphertext.txt"
check "marker (text, hex or base64) in the full product dump" \
  "$(count_marker "$OUT/dump-protected.sql")" 0

echo
echo "=== 5. no token in logs or queue payloads ==="
REDIS_DUMP="$OUT/redis.txt"
docker exec "$REDIS_NAME" sh -c \
  'redis-cli --scan | while read -r key; do
     case "$(redis-cli type "$key")" in
       hash) redis-cli --raw hgetall "$key" ;;
       string) redis-cli --raw get "$key" ;;
       list) redis-cli --raw lrange "$key" 0 -1 ;;
       zset) redis-cli --raw zrange "$key" 0 -1 ;;
     esac
   done' > "$REDIS_DUMP"
check "API log is non-empty and traced the run" \
  "$( [ "$(grep -c 'StepRunnerService.claim' "$OUT/api.log" || true)" -gt 0 ] && echo yes || echo no)" yes
check "runner log is non-empty and processed a job" \
  "$( [ "$(grep -c -i 'run-step' "$OUT/runner.log" || true)" -gt 0 ] && echo yes || echo no)" yes
check "marker in API log" "$(count_marker "$OUT/api.log")" 0
check "marker in runner log (RUST_LOG=debug)" "$(count_marker "$OUT/runner.log")" 0
check "marker in Redis keys and job payloads" "$(count_marker "$REDIS_DUMP")" 0

echo
echo "=== 6. key rotation: v1 -> v2 ==="
use_keys "$KEY_V2" 2 "1:$KEY_V1"
start_api
(cd "$BACKEND" && ROTATE_DRY_RUN=1 pnpm --silent run rotate:key)
(cd "$BACKEND" && pnpm --silent run rotate:key) | tee "$OUT/rotate.txt"
check "connection row now on key version 2" \
  "$(psql_q "select key_version from connections")" 2
use_keys "$KEY_V2" 2
probe check | tee "$OUT/check-v2.txt"
check "v2 key alone decrypts the rotated row" \
  "$(grep -c 'token matches the marker' "$OUT/check-v2.txt" || true)" 1
use_keys "$KEY_V1" 1
probe check | tee "$OUT/check-v1.txt"
check "retired v1 key no longer opens the row" \
  "$(grep -c 'No decryption key is configured for key version 2' "$OUT/check-v1.txt" || true)" 1
use_keys "$KEY_V2" 2 "1:$KEY_V1"

echo
echo "=== 7. tamper: flip one bit of one ciphertext byte in the database ==="
psql_q "update connections set status = 'active', last_error = null" >/dev/null
echo "(connection reset to active: run 1's real 401 had disabled it)"
psql_q "select 'byte 40 before: ' || get_byte(credentials_enc, 40) from connections"
psql_q "update connections set credentials_enc =
        set_byte(credentials_enc, 40, get_byte(credentials_enc, 40) # 1)" >/dev/null
psql_q "select 'byte 40 after:  ' || get_byte(credentials_enc, 40) from connections"
RUNNER_CALLS_BEFORE="$(grep -c '"call.id"' "$OUT/runner.log" || true)"
probe run | tee "$OUT/run-2.txt"
check "run 2 step refused by the API before a plan is built" \
  "$(grep -c 'step post failed fatal Stored credentials failed the integrity check' "$OUT/run-2.txt" || true)" 1
check "runner made no provider call for run 2" \
  "$(grep -c '"call.id"' "$OUT/runner.log" || true)" "$RUNNER_CALLS_BEFORE"
psql_q "select 'connection status ' || status::text || ': ' || coalesce(last_error, '') from connections" \
  | tee "$OUT/tamper-status.txt"
check "connection stays active after tamper (no mass-disconnect)" \
  "$(grep -c '^connection status active:' "$OUT/tamper-status.txt" || true)" 1
probe test | tee "$OUT/tamper-test.txt"
check "connection test refuses the tampered credential" \
  "$(grep -c 'failed the integrity check' "$OUT/tamper-test.txt" || true)" 1

echo
echo "=== 8. row binding: a ciphertext copied to another row is refused ==="
probe seed-second | tee "$OUT/seed-second.txt"
CONN_1="$(psql_q "select id from connections where external_account_id = 'seccrypto-probe'")"
CONN_2="$(psql_q "select id from connections where external_account_id = 'seccrypto-probe-2'")"
CONN_2_BACKUP="$(psql_q "select encode(credentials_enc, 'hex') from connections where id = '$CONN_2'")"
psql_q "update connections set credentials_enc =
        (select credentials_enc from connections where id = '$CONN_1')
        where id = '$CONN_2'" >/dev/null
probe check-second | tee "$OUT/swap-check.txt"
check "copied ciphertext refused under the other row identity" \
  "$(grep -c 'refused: Stored credentials failed the integrity check' "$OUT/swap-check.txt" || true)" 1
psql_q "update connections set credentials_enc = decode('$CONN_2_BACKUP', 'hex')
        where id = '$CONN_2'" >/dev/null
probe check-second | tee "$OUT/swap-restored.txt"
check "restored ciphertext decrypts under its own row identity" \
  "$(grep -c 'token matches the marker' "$OUT/swap-restored.txt" || true)" 1

echo
echo "=== 9. logs again, after rotation, tamper and swap ==="
check "marker in API log" "$(count_marker "$OUT/api.log")" 0
check "marker in runner log" "$(count_marker "$OUT/runner.log")" 0

echo
if [ "$FAILED" -eq 0 ]; then
  echo "SEC-CRYPTO: all checks passed. Artifacts in $OUT"
else
  echo "SEC-CRYPTO: some checks failed. Artifacts in $OUT"
  exit 1
fi
