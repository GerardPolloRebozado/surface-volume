#!/usr/bin/env bash
set -euo pipefail

# ENG-ASYNC check: a run is persisted in Postgres before its step job is
# enqueued, sits queued while no runner consumes, and completes unchanged
# once a runner starts. The API/queue consumer are never restarted.
#
# Prerequisites: API on ${API_URL:-http://localhost:8080} with Postgres and
# Redis up, and INTERNAL_SERVICE_TOKEN set on the API to the same value this
# script passes to the runner (default: test-token).
#
# Env:
#   API_URL=http://localhost:8080
#   INTERNAL_SERVICE_TOKEN=test-token   Token the spawned runner presents
#   REDIS_URL=redis://localhost:6380    Redis the spawned runner consumes
#   MANAGE_RUNNER=1                     Spawn `cargo run -- work` if still queued
#   PG_CONTAINER=surface-datastores-postgres-1  Optional psql cross-check

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT="${LOG_DIR:-/tmp/opencode}/eng-async"
mkdir -p "$OUT"
API="${API_URL:-http://localhost:8080}"

echo "=== checking api ==="
curl -fsS "$API/about.json" > "$OUT/about.json"

echo "=== creating run with no runner consuming, then starting one ==="
API_URL="$API" ROOT="$ROOT" OUT="$OUT" \
INTERNAL_SERVICE_TOKEN="${INTERNAL_SERVICE_TOKEN:-test-token}" \
REDIS_URL="${REDIS_URL:-redis://localhost:6380}" \
MANAGE_RUNNER="${MANAGE_RUNNER:-1}" \
node <<'NODE' | tee "$OUT/run.txt"
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const API = process.env.API_URL;
const OUT = process.env.OUT;
const TOKEN = process.env.INTERNAL_SERVICE_TOKEN;
const MANAGE = process.env.MANAGE_RUNNER === '1';
const EMAIL = `async-${Date.now()}@example.com`;
const USERNAME = `async${Date.now()}`;
const PASSWORD = 'long-enough-password-123';

async function call(p, tok, init = {}) {
  const r = await fetch(`${API}${p}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(tok ? { authorization: `Bearer ${tok}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${p} -> ${r.status}: ${t}`);
  return t ? JSON.parse(t) : undefined;
}
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

async function pollRun(tok, runId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let run;
  while (Date.now() < deadline) {
    run = await call(`/runs/${runId}`, tok);
    if (['succeeded', 'failed', 'cancelled'].includes(run.status)) return run;
    await sleep(500);
  }
  throw new Error(`run did not finish within ${timeoutMs}ms (last: ${run?.status})`);
}

async function main() {
  await call('/auth/sign-up', undefined, {
    method: 'POST',
    body: JSON.stringify({ username: USERNAME, email: EMAIL, password: PASSWORD }),
  });
  const auth = await call('/auth/sign-in', undefined, {
    method: 'POST',
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const tok = auth.accessToken;

  const conn = await call('/connections', tok, {
    method: 'POST',
    body: JSON.stringify({
      appId: 'ai',
      credentials: { provider: 'deterministic', apiKey: 'offline-demo-key' },
    }),
  });

  const definition = {
    trigger: {
      id: 'trigger',
      appId: 'timer',
      triggerKey: 'every_interval',
      inputs: { interval_minutes: 5 },
    },
    nodes: [
      {
        id: 'classify_1',
        name: 'Classify the report',
        type: 'action',
        appId: 'ai',
        actionKey: 'classify',
        credentialId: conn.id,
        inputs: {
          text: 'Bug: the builder crashes when a second node is dropped.',
          categories: 'bug, question, praise, spam',
          instructions:
            'Sort the message into one category. Signal words:\n- bug: crashes, broken, error\n- question: how, why\n- praise: thanks, great\n- spam: promotion, offer',
        },
      },
    ],
    links: [{ id: 'l1', from: 'trigger', to: 'classify_1' }],
  };

  const wf = await call('/workflows', tok, {
    method: 'POST',
    body: JSON.stringify({ name: 'ENG-ASYNC queue check' }),
  });
  await call(`/workflows/${wf.id}`, tok, {
    method: 'PUT',
    body: JSON.stringify({ name: 'ENG-ASYNC queue check', definition }),
  });
  await call(`/workflows/${wf.id}/enable`, tok, { method: 'POST' });
  const { runId } = await call(`/workflows/${wf.id}/run`, tok, { method: 'POST' });

  const first = await call(`/runs/${runId}`, tok);
  await sleep(1500);
  const second = await call(`/runs/${runId}`, tok);
  console.log(`run: ${runId} first_status=${first.status} after_1_5s=${second.status}`);
  console.log(`workflow: ${wf.id}`);
  console.log(`demo user: ${EMAIL} / ${PASSWORD}`);

  let child = null;
  try {
    if (second.status === 'queued' && MANAGE) {
      const logFd = fs.openSync(path.join(OUT, 'runner.log'), 'a');
      child = spawn('cargo', ['run', '--quiet', '--', 'work'], {
        cwd: path.join(process.env.ROOT, 'packages/runner-rs'),
        env: {
          ...process.env,
          INTERNAL_SERVICE_TOKEN: TOKEN,
          API_BASE_URL: API,
          REDIS_URL: process.env.REDIS_URL,
          RUNNER_CONCURRENCY: '2',
        },
        stdio: ['ignore', logFd, logFd],
      });
      console.log('runner: spawned (none was consuming)');
    } else if (second.status === 'queued') {
      console.log('run stays queued: start a runner (cargo run -- work) and re-check GET /runs/' + runId);
      return;
    } else {
      console.log('runner: already consuming, not spawning one');
    }

    const run = await pollRun(tok, runId, child ? 180_000 : 60_000);
    console.log(`run: ${runId} status=${run.status}`);
    for (const s of run.steps) console.log(`  step ${s.nodeId}: ${s.status}`);
    if (run.status !== 'succeeded') throw new Error(`run ended ${run.status}: ${run.errorMessage ?? ''}`);
    if (!run.steps.every((s) => s.status === 'succeeded')) throw new Error('not all steps succeeded');

    const history = await call(`/workflows/${wf.id}/runs`, tok);
    const entry = history.find((h) => h.id === runId);
    if (!entry) throw new Error('run missing from workflow run history');
    console.log(`history: queued_at=${entry.queuedAt} started_at=${entry.startedAt} finished_at=${entry.finishedAt}`);
    if (!(entry.queuedAt < entry.startedAt && entry.startedAt <= entry.finishedAt)) {
      throw new Error('timestamps do not show queued -> started -> finished order');
    }
  } finally {
    if (child) {
      child.kill('SIGTERM');
      await sleep(500);
      if (!child.killed) child.kill('SIGKILL');
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
NODE

RUN_ID="$(sed -n 's/^run: \([^ ]*\) .*/\1/p' "$OUT/run.txt" | head -1)"
echo "=== cross-check in postgres (optional) ==="
PG="${PG_CONTAINER:-surface-datastores-postgres-1}"
if docker inspect -f '{{.State.Running}}' "$PG" >/dev/null 2>&1; then
  docker exec "$PG" psql -U postgres -d surface_volume -Atc \
    "select status || ' queued=' || queued_at || ' started=' || started_at || ' finished=' || finished_at from workflow_runs where id = '$RUN_ID';" \
    | tee "$OUT/db-run.txt"
  docker exec "$PG" psql -U postgres -d surface_volume -Atc \
    "select seq || ' ' || node_id || ' ' || status from run_steps where run_id = '$RUN_ID' order by seq;" \
    | tee "$OUT/db-steps.txt"
else
  echo "postgres container $PG not running; skipped"
fi

echo "evidence written to $OUT"
