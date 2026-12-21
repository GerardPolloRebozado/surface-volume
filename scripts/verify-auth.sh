#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API="${API_URL:-http://localhost:8080}"
PG="${PG_CONTAINER:-surface-datastores-postgres-1}"
OUT="${LOG_DIR:-/tmp/opencode}/sec-auth"
EMAIL="auth-proof-$(date +%s)@example.com"
IDENTIFIER="sign_in:$EMAIL"
mkdir -p "$OUT"

echo "=== replay: three failed sign-ins with a limit of two ==="
for attempt in 1 2 3; do
  code="$(curl -s -D "$OUT/headers-$attempt.txt" -o "$OUT/body-$attempt.json" \
    -w '%{http_code}' -X POST "$API/auth/sign-in" -H 'content-type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"password\":\"wrong-password-$attempt\"}")"
  retry="$(grep -i '^retry-after:' "$OUT/headers-$attempt.txt" | tr -d '\r' | awk '{print $2}' || true)"
  echo "attempt $attempt: status=$code retry-after=${retry:-none}"
done

echo "=== stored attempts: address, time, no password ==="
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "select identifier, ip, success, reason, created_at from login_attempts where identifier='$IDENTIFIER' order by created_at;"
echo "password markers in stored rows: $(docker exec "$PG" psql -U postgres -d surface_volume -Atc "select count(*) from login_attempts where identifier='$IDENTIFIER' and (reason like '%wrong-password%' or reason like '%password%');")"

echo "=== rate-limit audit indicator ==="
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "select action, ip, metadata from audit_logs where action='auth.rate_limited' and target_id='$IDENTIFIER' order by id desc limit 3;"

echo "=== cleanup ==="
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "delete from login_attempts where identifier='$IDENTIFIER';" > /dev/null
echo "the auth.rate_limited row is kept: audit_logs is append-only"
echo "evidence written to $OUT"
