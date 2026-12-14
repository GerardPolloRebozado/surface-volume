#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API="${API_URL:-http://localhost:8080}"
PG="${PG_CONTAINER:-surface-datastores-postgres-1}"
OUT="${LOG_DIR:-/tmp/opencode}/sec-templates"
TS="$(date +%s)"
EMAIL="templates-proof-$TS@example.com"
mkdir -p "$OUT"

curl -fsS -X POST "$API/auth/sign-up" -H 'content-type: application/json' \
  -d "{\"username\":\"templates$TS\",\"email\":\"$EMAIL\",\"password\":\"long-enough-password-123\"}" > "$OUT/signup.json"
curl -fsS -c "$OUT/cookies.txt" -X POST "$API/auth/sign-in" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"long-enough-password-123\"}" > "$OUT/signin.json"

WID="$(curl -fsS -b "$OUT/cookies.txt" -X POST "$API/workflows" -H 'content-type: application/json' \
  -d '{"name":"Template source"}' | jq -r '.id')"
DEFINITION='{"trigger":{"id":"t1","appId":"timer","triggerKey":"every_interval","inputs":{"interval_minutes":5}},"nodes":[{"id":"a1","type":"action","appId":"http","actionKey":"request","inputs":{}}],"links":[{"id":"l1","from":"t1","to":"a1"}]}'
curl -fsS -b "$OUT/cookies.txt" -X PUT "$API/workflows/$WID" -H 'content-type: application/json' \
  -d "{\"name\":\"Template source\",\"description\":\"demo\",\"definition\":$DEFINITION}" > "$OUT/saved.json"

echo "=== export ==="
curl -fsS -b "$OUT/cookies.txt" -X POST "$API/templates/export" -H 'content-type: application/json' \
  -d "{\"workflowId\":\"$WID\"}" > "$OUT/template.json"
jq '{format, version, title, requiredApps, checksum, hasCredential: (.definition.nodes[0] | has("credentialId"))}' "$OUT/template.json"

echo "=== tampered import ==="
jq '{file: (. + {checksum: "deadbeef"})}' "$OUT/template.json" | curl -sS \
  -b "$OUT/cookies.txt" -X POST "$API/templates/import" -H 'content-type: application/json' \
  --data-binary @- | tee "$OUT/tampered.json"
echo

echo "=== valid import ==="
jq '{file: .}' "$OUT/template.json" | curl -fsS \
  -b "$OUT/cookies.txt" -X POST "$API/templates/import" -H 'content-type: application/json' \
  --data-binary @- > "$OUT/imported.json"
jq '{id, title, requiredApps, useCount}' "$OUT/imported.json"
TID="$(jq -r '.id' "$OUT/imported.json")"

echo "=== use without subscriptions ==="
curl -sS -b "$OUT/cookies.txt" -X POST "$API/templates/$TID/use" -H 'content-type: application/json' \
  -d '{}' | tee "$OUT/missing.json"
echo

echo "=== connect required apps and use ==="
for app in timer http; do
  curl -fsS -b "$OUT/cookies.txt" -X POST "$API/connections" -H 'content-type: application/json' \
    -d "{\"appId\":\"$app\",\"credentials\":{}}" > "$OUT/connection-$app.json"
done
curl -fsS -b "$OUT/cookies.txt" -X POST "$API/templates/$TID/use" -H 'content-type: application/json' \
  -d '{}' > "$OUT/used.json"
jq '{id, name, version, actionCredential: .nodes[0].credentialId, triggerCredential: .trigger.credentialId}' "$OUT/used.json"

echo "=== cleanup ==="
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "delete from workflow_runs where user_id in (select id from users where email like 'templates-proof-%'); \
   delete from workflows where user_id in (select id from users where email like 'templates-proof-%'); \
   delete from users where email like 'templates-proof-%';" > /dev/null
echo "evidence written to $OUT"
