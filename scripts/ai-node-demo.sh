#!/usr/bin/env bash
# AI-NODE evidence: drives a running API + runner through every acceptance criterion.
#
#   bash scripts/ai-node-demo.sh core      # determinism, cache, dry run, preview, save-time key check
#   bash scripts/ai-node-demo.sh size      # API started with AI_MAX_INPUT_CHARS=50
#   bash scripts/ai-node-demo.sh quota     # API started with AI_DAILY_CALLS_PER_USER=2
#   bash scripts/ai-node-demo.sh timeout   # API started with AI_PROVIDER=anthropic, AI_TIMEOUT_MS=500,
#                                          # ANTHROPIC_BASE_URL=http://127.0.0.1:9555 (scripts/ai-hanging-provider.mjs)
#   bash scripts/ai-node-demo.sh prompts   # AI-PROMPT: bad version live, rollback in active.json, node pin.
#                                          # Edits PROMPTS_DIR/active.json and restores it on exit.
#
# Each mode signs up a fresh user, so quotas and caches never leak between modes.
set -euo pipefail

API="${API:-http://localhost:8080}"
PG_CONTAINER="${PG_CONTAINER:-surface-datastores-postgres-1}"
MODE="${1:-core}"
OUT="$(mktemp -d)"
TOKEN=""
USER_ID=""

say() { printf '\n== %s\n' "$*"; }

api() {
  local method="$1" path="$2" body="${3:-}"
  if [ -n "$body" ]; then
    curl -sS -X "$method" "$API$path" -H "authorization: Bearer $TOKEN" \
      -H 'content-type: application/json' --data "$body"
  else
    curl -sS -X "$method" "$API$path" -H "authorization: Bearer $TOKEN"
  fi
}

api_status() {
  local method="$1" path="$2" body="$3"
  curl -sS -o /dev/stderr -w '%{http_code}' -X "$method" "$API$path" \
    -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' --data "$body"
}

sign_up() {
  local stamp email password
  stamp="$(date +%s)$RANDOM"
  email="ai-demo-$stamp@example.com"
  password="Demo-Passw0rd-$stamp!"
  curl -sS -o /dev/null -X POST "$API/auth/sign-up" -H 'content-type: application/json' \
    --data "{\"email\":\"$email\",\"username\":\"ai_demo_$stamp\",\"password\":\"$password\"}"
  TOKEN="$(curl -sS -X POST "$API/auth/sign-in" -H 'content-type: application/json' \
    --data "{\"email\":\"$email\",\"password\":\"$password\"}" | jq -r .accessToken)"
  USER_ID="$(api GET /auth/me | jq -r '.id // .user.id')"
  echo "user: $email"
}

connect_ai() {
  api POST /connections "{\"appId\":\"ai\",\"credentials\":{\"apiKey\":\"${AI_DEMO_KEY:-offline-demo-key}\"}}" | jq -r .id
}

new_workflow() {
  api POST /workflows "{\"name\":\"$1\"}" | jq -r .id
}

definition() {
  local connection="$1" use_cache="$2" dry_run="$3" text="$4"
  jq -n --arg c "$connection" --arg cache "$use_cache" --arg dry "$dry_run" --arg text "$text" '{
    trigger: { id: "trigger", appId: "timer", triggerKey: "every_interval", inputs: { interval_minutes: "60" } },
    nodes: [
      { id: "classify_1", type: "action", appId: "ai", actionKey: "classify", credentialId: $c,
        inputs: { text: $text, categories: "question, bug, praise, spam", useCache: $cache, dryRun: $dry } },
      { id: "route", type: "branch", paths: [
        { name: "bug", conditions: [[{ left: "classify_1.category", op: "eq", right: "bug" }]] },
        { name: "other", conditions: [[{ left: "classify_1.category", op: "exists" }]] } ] },
      { id: "extract_1", type: "action", appId: "ai", actionKey: "extract", credentialId: $c,
        inputs: {
          text: ("Ticket: SUP-311\nSeverity: 2\nRegression: yes\nCategory: {{ classify_1.category }}\nReason: {{ classify_1.reason }}"),
          fields: "[{\"key\":\"ticket\",\"type\":\"string\"},{\"key\":\"severity\",\"type\":\"number\"},{\"key\":\"regression\",\"type\":\"boolean\"},{\"key\":\"category\",\"type\":\"string\"}]",
          useCache: $cache, dryRun: $dry } }
    ],
    links: [
      { id: "l1", from: "trigger", to: "classify_1" },
      { id: "l2", from: "classify_1", to: "route" },
      { id: "l3", from: "route", fromPath: "bug", to: "extract_1" }
    ]
  }'
}

save() {
  local workflow="$1" name="$2" definition="$3"
  api PUT "/workflows/$workflow" "$(jq -n --arg n "$name" --argjson d "$definition" '{name: $n, definition: $d}')" >/dev/null
}

run_and_wait() {
  local workflow="$1" run status
  run="$(api POST "/workflows/$workflow/run" | jq -r .runId)"
  for _ in $(seq 1 60); do
    status="$(api GET "/runs/$run" | jq -r .status)"
    case "$status" in succeeded|failed|cancelled) break ;; esac
    sleep 0.5
  done
  echo "$run"
}

steps() {
  api GET "/runs/$1" | jq '{status, steps: [.steps[] | select(.nodeId != "trigger") | {nodeId, status, branchTaken, errorKind, errorMessage, outputs}]}'
}

usage_calls() {
  docker exec "$PG_CONTAINER" psql -U postgres -d surface_volume -tAc \
    "select count(*) from ai_invocations i join run_steps s on s.id = i.step_id join workflow_runs r on r.id = s.run_id where r.user_id = '$USER_ID'" 2>/dev/null || echo "n/a"
}

core() {
  sign_up
  local connection workflow text
  connection="$(connect_ai)"
  text="Since the last update the app crashes on login. Looks like a bug."

  say "1. Deterministic provider: same workflow, cache off, run twice"
  workflow="$(new_workflow 'AI determinism')"
  save "$workflow" 'AI determinism' "$(definition "$connection" false false "$text")"
  local first second
  first="$(run_and_wait "$workflow")"
  second="$(run_and_wait "$workflow")"
  steps "$first" | tee "$OUT"/ai-node-run1.json
  steps "$second" > "$OUT"/ai-node-run2.json
  if diff <(jq -S '.steps' "$OUT"/ai-node-run1.json) <(jq -S '.steps' "$OUT"/ai-node-run2.json) >/dev/null; then
    echo "IDENTICAL: run $first and run $second published the same outputs"
  else
    echo "DIFFERENT:"; diff <(jq -S . "$OUT"/ai-node-run1.json) <(jq -S . "$OUT"/ai-node-run2.json) || true
  fi
  echo "outbound calls so far: $(usage_calls)"

  say "2. Cache: identical work, cache on, run twice"
  workflow="$(new_workflow 'AI cache')"
  save "$workflow" 'AI cache' "$(definition "$connection" true false "$text")"
  local before after
  before="$(usage_calls)"
  first="$(run_and_wait "$workflow")"
  second="$(run_and_wait "$workflow")"
  after="$(usage_calls)"
  echo "first run : $(api GET "/runs/$first" | jq -c '[.steps[] | select(.nodeId|startswith("classify","extract")) | {nodeId, cached: .outputs.meta.cached}]')"
  echo "second run: $(api GET "/runs/$second" | jq -c '[.steps[] | select(.nodeId|startswith("classify","extract")) | {nodeId, cached: .outputs.meta.cached}]')"
  echo "outbound calls: before=$before after=$after (2 nodes x 1 run = 2 new calls)"

  say "3. Dry run node: request published, nothing sent"
  workflow="$(new_workflow 'AI dry run')"
  save "$workflow" 'AI dry run' "$(definition "$connection" true true "$text")"
  before="$(usage_calls)"
  first="$(run_and_wait "$workflow")"
  api GET "/runs/$first" | jq '.steps[] | select(.nodeId == "classify_1") | .outputs'
  echo "outbound calls: before=$before after=$(usage_calls)"

  say "4. Preview endpoint (builder 'Preview request' button)"
  api POST /apps/ai/actions/extract/preview \
    '{"inputs":{"text":"{{ trigger.body }}","fields":"[{\"key\":\"amount\",\"type\":\"number\"}]"}}' | jq .

  say "5. Save refused: key path to an undeclared key"
  local bad
  bad="$(definition "$connection" true false "$text" | jq '.nodes += [{id:"notify", type:"action", appId:"ai", actionKey:"classify", credentialId:.nodes[0].credentialId, inputs:{text:"{{ extract_1.total }}", categories:"a, b"}}] | .links += [{id:"l4", from:"extract_1", to:"notify"}]')"
  echo "HTTP $(api_status PUT "/workflows/$workflow" "$(jq -n --argjson d "$bad" '{name:"AI dry run", definition:$d}')" 2>"$OUT"/ai-node-save.json)"
  jq . "$OUT"/ai-node-save.json
}

limit_run() {
  local title="$1" text="$2" runs="$3"
  sign_up
  local connection workflow run
  connection="$(connect_ai)"
  workflow="$(new_workflow "$title")"
  save "$workflow" "$title" "$(definition "$connection" false false "$text")"
  for n in $(seq 1 "$runs"); do
    run="$(run_and_wait "$workflow")"
    echo "run $n: $(api GET "/runs/$run" | jq -c '{status, failed: [.steps[] | select(.status=="failed") | {nodeId, errorKind, errorMessage}]}')"
  done
}

PROMPTS_DIR="${PROMPTS_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/packages/backend-nestjs/prompts}"

set_active_classify() {
  jq --arg v "$1" '.classify = $v' "$PROMPTS_DIR/active.json.demo-backup" > "$PROMPTS_DIR/active.json"
  echo "active.json -> classify: $(jq -r .classify "$PROMPTS_DIR/active.json")"
}

classify_only() {
  local connection="$1" pin="$2"
  jq -n --arg c "$connection" --arg pin "$pin" '{
    trigger: { id: "trigger", appId: "timer", triggerKey: "every_interval", inputs: { interval_minutes: "60" } },
    nodes: [
      { id: "classify_1", type: "action", appId: "ai", actionKey: "classify", credentialId: $c,
        inputs: { text: "The builder crashes every time I drop a second node.",
                  categories: "question, bug, praise, spam", useCache: false, promptVersion: $pin } }
    ],
    links: [ { id: "l1", from: "trigger", to: "classify_1" } ]
  }'
}

classify_result() {
  api GET "/runs/$1" | jq -c '.steps[] | select(.nodeId == "classify_1") | {status, promptVersion: .outputs.meta.promptVersion, category: .outputs.category, reason: .outputs.reason}'
}

prompts() {
  cp "$PROMPTS_DIR/active.json" "$PROMPTS_DIR/active.json.demo-backup"
  trap 'mv "$PROMPTS_DIR/active.json.demo-backup" "$PROMPTS_DIR/active.json"; echo "active.json restored"' EXIT
  sign_up
  local connection workflow run
  connection="$(connect_ai)"
  workflow="$(new_workflow 'AI prompt rollback')"
  save "$workflow" 'AI prompt rollback' "$(classify_only "$connection" "")"

  say "1. The bad prompt change is live (no pin on the node)"
  set_active_classify classify@3
  run="$(run_and_wait "$workflow")"; echo "run $run: $(classify_result "$run")"

  say "2. Rollback: active.json points back to classify@2; same API process, no source change"
  set_active_classify classify@2
  run="$(run_and_wait "$workflow")"; echo "run $run: $(classify_result "$run")"

  say "3. Per-node pin: promptVersion = classify@1 saved on the node (new workflow version)"
  save "$workflow" 'AI prompt rollback' "$(classify_only "$connection" classify@1)"
  run="$(run_and_wait "$workflow")"; echo "run $run: $(classify_result "$run")"

  say "4. Unknown version pinned: the step fails before any call"
  save "$workflow" 'AI prompt rollback' "$(classify_only "$connection" classify@9)"
  run="$(run_and_wait "$workflow")"
  api GET "/runs/$run" | jq -c '.steps[] | select(.nodeId == "classify_1") | {status, errorKind, errorMessage}'

  say "5. Recorded version of every outbound call (ai_invocations.request)"
  docker exec "$PG_CONTAINER" psql -U postgres -d surface_volume -c \
    "select i.created_at, i.request->>'promptVersion' as prompt_version, i.response->>'category' as category from ai_invocations i join run_steps s on s.id = i.step_id join workflow_runs r on r.id = s.run_id where r.user_id = '$USER_ID' order by i.created_at" 2>/dev/null || echo "n/a"
}

case "$MODE" in
  core) core ;;
  size) say "Size limit (AI_MAX_INPUT_CHARS)"; limit_run 'AI size' "This text is long enough to cross a fifty character limit." 1 ;;
  quota) say "Daily call quota (AI_DAILY_CALLS_PER_USER)"; limit_run 'AI quota' "Is there a way to export my data? question" 3 ;;
  timeout) say "Timeout (AI_TIMEOUT_MS)"; limit_run 'AI timeout' "A bug report" 1 ;;
  prompts) prompts ;;
  *) echo "usage: $0 core|size|quota|timeout|prompts" >&2; exit 2 ;;
esac
