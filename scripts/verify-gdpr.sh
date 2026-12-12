#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT="${LOG_DIR:-/tmp/opencode}/sec-gdpr"
API="${API_URL:-http://localhost:8080}"
PG="${PG_CONTAINER:-surface-datastores-postgres-1}"
TS="$(date +%s)"
EMAIL="gdpr-proof-$TS@example.com"
USERNAME="gdprproof$TS"
mkdir -p "$OUT"

curl -fsS -X POST "$API/auth/sign-up" \
  -H 'content-type: application/json' \
  -d "{\"username\":\"$USERNAME\",\"email\":\"$EMAIL\",\"password\":\"long-enough-password-123\"}" \
  > "$OUT/signup.json"

curl -fsS -c "$OUT/cookies.txt" -X POST "$API/auth/sign-in" \
  -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"long-enough-password-123\"}" \
  > "$OUT/signin.json"

echo "=== export ==="
curl -fsS -b "$OUT/cookies.txt" "$API/gdpr/export" > "$OUT/export.json"
jq '{schemaVersion, email: .user.email, connections: (.connections|length), workflows: (.workflows|length), runs: (.runs|length)}' "$OUT/export.json"
echo "credential-like fields in export: $(grep -Ec 'credentialsEnc|accessToken|refreshToken|passwordHash' "$OUT/export.json" || true)"

echo "=== retention ==="
curl -fsS -b "$OUT/cookies.txt" -X POST "$API/gdpr/retention" > "$OUT/retention.json"
jq '{runsDeleted, payloadsCleared, cutoff}' "$OUT/retention.json"

USER_ID="$(jq -r '.user.id' "$OUT/export.json")"
echo "=== erasure ==="
curl -fsS -b "$OUT/cookies.txt" -X POST "$API/gdpr/erasure" > "$OUT/erasure.json"
jq '{status, subjectHash, connectionsDeleted, workflowsDeleted, runsDeleted}' "$OUT/erasure.json"

echo "=== database checks ==="
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "select count(*) from users where id='$USER_ID';" | sed 's/^/users_left=/'
SUBJECT_HASH="$(jq -r '.subjectHash' "$OUT/erasure.json")"
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "select type, status, (user_id is null) from data_requests where subject_hash='$SUBJECT_HASH';" \
  | sed 's/^/data_request=/'
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "select action, (actor_id is null) from audit_logs where action='gdpr.erasure' and metadata->>'subjectHash'='$SUBJECT_HASH';" \
  | sed 's/^/audit=/'
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "select count(*) from login_attempts where identifier='$EMAIL';" | sed 's/^/login_attempts=/'

echo "evidence written to $OUT"
