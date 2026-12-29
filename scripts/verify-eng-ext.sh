#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API="${API_URL:-http://localhost:8080}"
PG="${PG_CONTAINER:-surface-datastores-postgres-1}"
OUT="${LOG_DIR:-/tmp/opencode}/sec-eng-ext"
EMAIL="ext-proof-$(date +%s)@example.com"
mkdir -p "$OUT"

echo "=== static interface + registration checks ==="
(
  cd "$SCRIPT_DIR/../packages/backend-nestjs"
  NODE_OPTIONS=--experimental-vm-modules npx -y node@26.15.0 node_modules/jest/bin/jest.js \
    src/apps/index.spec.ts src/apps/about.controller.spec.ts --runInBand
) | tee "$OUT/specs.txt" | tail -8

echo "=== public discovery ==="
curl -fsS "$API/about.json" > "$OUT/about.json"
jq '{schema_version, count: (.services|length), ids: [.services[].id]}' "$OUT/about.json"

echo "=== authenticated catalogue ==="
curl -fsS -X POST "$API/auth/sign-up" -H 'content-type: application/json' \
  -d "{\"username\":\"ext$(date +%s)\",\"email\":\"$EMAIL\",\"password\":\"long-enough-password-123\"}" > /dev/null
curl -fsS -c "$OUT/cookies.txt" -X POST "$API/auth/sign-in" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"long-enough-password-123\"}" > /dev/null
curl -fsS -b "$OUT/cookies.txt" "$API/apps" > "$OUT/apps.json"
jq '{count: length, ids: [.[].id]}' "$OUT/apps.json"

echo "=== same ids and field maps in both payloads ==="
jq -n --slurpfile about "$OUT/about.json" --slurpfile apps "$OUT/apps.json" \
  '{
    about_ids: [($about[0].services[].id)] | sort,
    apps_ids: [($apps[0][].id)] | sort,
    ids_match: (([$about[0].services[].id] | sort) == ([$apps[0][].id] | sort)),
    services_with_fields: [$about[0].services[] | select((.triggerFields != null) and (.actionFields != null))] | length
  }' | tee "$OUT/parity.json"

echo "=== cleanup ==="
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "delete from workflow_runs where user_id in (select id from users where email='$EMAIL'); \
   delete from workflows where user_id in (select id from users where email='$EMAIL'); \
   delete from users where email='$EMAIL';" > /dev/null
echo "evidence written to $OUT"
