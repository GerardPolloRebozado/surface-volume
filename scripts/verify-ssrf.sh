#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT="${LOG_DIR:-/tmp/opencode}/sec-ssrf"
PORT="${SSRF_TARGET_PORT:-9876}"
TMP="$(mktemp -d)"
mkdir -p "$OUT"

printf 'SYNTHETIC_SECRET' > "$TMP/secret"
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$TMP" \
  > "$OUT/target.log" 2>&1 &
TARGET_PID=$!
trap 'kill "$TARGET_PID" 2>/dev/null || true; rm -rf "$TMP"' EXIT

for _ in $(seq 1 30); do
  curl -sf "http://127.0.0.1:$PORT/secret" > /dev/null 2>&1 && break
  sleep 0.2
done

echo "=== without the plan guard: the controlled target is reachable ==="
curl -sS "http://127.0.0.1:$PORT/secret" | tee "$OUT/without-guard.txt"
echo

echo "=== with the guard: plan validation rejects the same address ==="
cd "$REPO_ROOT/packages/backend-nestjs"
pnpm exec jest src/connections/plan-egress.spec.ts --runInBand 2>&1 \
  | tee "$OUT/guard-tests.txt"

echo "=== blocked calls are recorded in audit_logs ==="
echo "security.ssrf.blocked | metadata.reason | metadata.targets"
