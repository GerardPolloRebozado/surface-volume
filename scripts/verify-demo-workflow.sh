#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT="${LOG_DIR:-/tmp/opencode}/demo-workflow"
mkdir -p "$OUT"

echo "=== checking api ==="
curl -fsS "${API_URL:-http://localhost:8080}/about.json" > "$OUT/about.json"

echo "=== seeding and running the demo workflow ==="
(
  cd "$ROOT/packages/backend-nestjs"
  pnpm run seed:demo
) | tee "$OUT/seed.txt"

echo "=== checking the four reactions and condition ==="
for step in 'step trigger: succeeded' 'step classify_1: succeeded' \
  'step filter: succeeded' 'step extract_2: succeeded' \
  'step classify_3: succeeded' 'step extract_4: succeeded'; do
  grep -q "$step" "$OUT/seed.txt" || { echo "missing $step" >&2; exit 1; }
done
echo "all 1 trigger + 1 condition + 4 reactions succeeded"

echo "=== checking run history ==="
API="${API_URL:-http://localhost:8080}"
EMAIL="$(sed -n 's/^demo user: \([^ ]*\) .*/\1/p' "$OUT/seed.txt")"
PASSWORD="$(sed -n 's|^demo user: [^ ]* / \(.*\)$|\1|p' "$OUT/seed.txt")"
WORKFLOW_ID="$(sed -n 's/^workflow: \(.*\)$/\1/p' "$OUT/seed.txt")"
RUN_ID="$(sed -n 's/^run: \([^ ]*\) .*/\1/p' "$OUT/seed.txt")"
TOKEN="$(curl -fsS -X POST "$API/auth/sign-in" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | node -e \
  'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).accessToken))')"
curl -fsS -H "authorization: Bearer $TOKEN" \
  "$API/workflows/$WORKFLOW_ID/runs" > "$OUT/history.json"
grep -q "$RUN_ID" "$OUT/history.json" || { echo "run missing from history" >&2; exit 1; }
echo "run $RUN_ID is visible in workflow run history"
echo "evidence written to $OUT"
