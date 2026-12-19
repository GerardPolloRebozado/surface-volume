#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API="${API_URL:-http://localhost:8080}"
PG="${PG_CONTAINER:-surface-datastores-postgres-1}"
OUT="${LOG_DIR:-/tmp/opencode}/sec-marketplace"
TS="$(date +%s)"
AUTHOR_EMAIL="marketplace-author-$TS@example.com"
OTHER_EMAIL="marketplace-user-$TS@example.com"
mkdir -p "$OUT"

signup_signin() {
  local email="$1" cookies="$2" username="$3"
  curl -fsS -X POST "$API/auth/sign-up" -H 'content-type: application/json' \
    -d "{\"username\":\"$username\",\"email\":\"$email\",\"password\":\"long-enough-password-123\"}" > /dev/null
  curl -fsS -c "$cookies" -X POST "$API/auth/sign-in" -H 'content-type: application/json' \
    -d "{\"email\":\"$email\",\"password\":\"long-enough-password-123\"}" > /dev/null
}

signup_signin "$AUTHOR_EMAIL" "$OUT/author.txt" "author$TS"
signup_signin "$OTHER_EMAIL" "$OUT/other.txt" "other$TS"

WID="$(curl -fsS -b "$OUT/author.txt" -X POST "$API/workflows" -H 'content-type: application/json' \
  -d '{"name":"Marketplace demo"}' | jq -r '.id')"
DEFINITION='{"trigger":{"id":"t1","appId":"timer","triggerKey":"every_interval","inputs":{"interval_minutes":5}},"nodes":[{"id":"a1","type":"action","appId":"http","actionKey":"request","inputs":{}}],"links":[{"id":"l1","from":"t1","to":"a1"}]}'
curl -fsS -b "$OUT/author.txt" -X PUT "$API/workflows/$WID" -H 'content-type: application/json' \
  -d "{\"name\":\"Marketplace demo\",\"description\":\"demo\",\"definition\":$DEFINITION}" > /dev/null

echo "=== export and publish ==="
curl -fsS -b "$OUT/author.txt" -X POST "$API/templates/export" -H 'content-type: application/json' \
  -d "{\"workflowId\":\"$WID\"}" > "$OUT/template.json"
TID="$(curl -fsS -b "$OUT/author.txt" "$API/templates?scope=mine" | jq -r '.[0].id')"
curl -fsS -b "$OUT/author.txt" -X PATCH "$API/templates/$TID/visibility" -H 'content-type: application/json' \
  -d '{"visibility":"public"}' > "$OUT/published.json"
jq '{title, requiredApps}' "$OUT/template.json"

echo "=== marketplace search ==="
curl -fsS -b "$OUT/other.txt" "$API/templates?scope=public&q=marketplace" > "$OUT/marketplace.json"
jq '[.[] | {title, authorName, visibility, useCount, hasShareToken: has("shareToken")}]' "$OUT/marketplace.json"

echo "=== unlist and share token ==="
curl -fsS -b "$OUT/author.txt" -X PATCH "$API/templates/$TID/visibility" -H 'content-type: application/json' \
  -d '{"visibility":"unlisted"}' > "$OUT/unlisted.json"
TOKEN="$(jq -r '.shareToken' "$OUT/unlisted.json")"
echo "share token present: $([ -n "$TOKEN" ] && echo yes || echo no)"
echo "wrong token status: $(curl -s -o /dev/null -w '%{http_code}' -b "$OUT/other.txt" "$API/templates/shared/wrong-token")"
curl -fsS -b "$OUT/other.txt" "$API/templates/shared/$TOKEN" > "$OUT/shared.json"
jq '{title, visibility, requiredApps}' "$OUT/shared.json"

echo "=== import by token ==="
curl -fsS -b "$OUT/other.txt" -X POST "$API/templates/shared/$TOKEN/import" > "$OUT/imported.json"
jq '{id, title, visibility, hasShareToken: has("shareToken")}' "$OUT/imported.json"
IMPORTED="$(jq -r '.id' "$OUT/imported.json")"
echo "private detail hidden from other user: $(curl -s -o /dev/null -w '%{http_code}' -b "$OUT/author.txt" "$API/templates/$IMPORTED")"

echo "=== bind connections and use ==="
for app in timer http; do
  curl -fsS -b "$OUT/other.txt" -X POST "$API/connections" -H 'content-type: application/json' \
    -d "{\"appId\":\"$app\",\"credentials\":{}}" > "$OUT/connection-$app.json"
done
curl -fsS -b "$OUT/other.txt" -X POST "$API/templates/$IMPORTED/use" -H 'content-type: application/json' \
  -d '{}' > "$OUT/used.json"
jq '{id, version, triggerCredential: .trigger.credentialId, actionCredential: .nodes[0].credentialId}' "$OUT/used.json"

echo "=== cleanup ==="
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "delete from workflow_runs where user_id in (select id from users where email in ('$AUTHOR_EMAIL','$OTHER_EMAIL')); \
   delete from workflows where user_id in (select id from users where email in ('$AUTHOR_EMAIL','$OTHER_EMAIL')); \
   delete from users where email in ('$AUTHOR_EMAIL','$OTHER_EMAIL');" > /dev/null
echo "evidence written to $OUT"
