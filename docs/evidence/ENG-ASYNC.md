# ENG-ASYNC — Async step queue

Design record: [ADR 0010](../adr/0010-step-queue.md).

## Feature

- Identifier: `ENG-ASYNC`.
- Claim: one queue job carries one step, Postgres commits before Redis is
  touched, the API plans and the Rust runner executes, and work queued while
  no runner is consuming completes unchanged when a runner starts. A lost
  wake-up is repaired from Postgres, not lost.

## How it works

- **One job = one step.** Queue `workflow`, job names `run-step` and `poll`
  ([queue.constants.ts](../../packages/backend-nestjs/src/queue/queue.constants.ts)).
  A step payload is `{ stepId, attempt, trace }`; a poll payload is
  `{ triggerId, dueAt }`. Job ids are `step:<stepId>:<attempt>` and
  `poll:<triggerId>:<dueAtMs>`
  ([job-ids.ts](../../packages/backend-nestjs/src/queue/job-ids.ts)): a retry
  is a new job, a duplicate enqueue of the same attempt is deduplicated, and
  a failed job is retried in place (`attempts: 2`, exponential backoff from
  2 s, priorities poll 1 / step 5)
  ([workflow.queue.ts](../../packages/backend-nestjs/src/queue/workflow.queue.ts)).
  No graph and no secret travels through Redis.
- **Postgres first, Redis second.** `RunsService.createFromEvent` creates the
  `WorkflowRun` (`queued`), the trigger step and every pending continuation
  step in one transaction, and only then enqueues
  ([runs.service.ts](../../packages/backend-nestjs/src/workflow/runs.service.ts)).
  The same order holds per step: `StepRunnerService.finish` commits the
  result and successor steps in a transaction, then enqueues continuations
  or the timed retry
  ([step-runner.service.ts](../../packages/backend-nestjs/src/internal/step-runner.service.ts)).
- **The API plans, the runner executes.** The runner claims a step with
  `POST /internal/steps/:stepId/claim`; the claim is an atomic
  `pending -> running` update (attempt incremented, run `queued -> running`),
  inputs are resolved and credentials attached by the API, and the runner
  either receives a finished result (backend-side action) or a plan to
  execute, then posts `POST /internal/steps/:stepId/result`.
  `/internal` is guarded by `x-service-token` compared in constant time
  against `INTERNAL_SERVICE_TOKEN`
  ([internal.guard.ts](../../packages/backend-nestjs/src/internal/internal.guard.ts)).
  Polls mirror this with `/internal/triggers/:triggerId/poll/claim|submit`.
  The runner is a separate process (`cargo run -- work`, default concurrency
  4) that can stop, restart or be replaced without touching the API.
- **Repair cron.** `ScheduleService.repair` runs every 30 minutes
  ([schedule.service.ts](../../packages/backend-nestjs/src/scheduler/schedule.service.ts)):
  due poll triggers are re-enqueued; steps stuck `running` for over 5 minutes
  return to `pending` (`step lease expired`, `retryable`) and are re-enqueued
  at the next attempt; steps still `pending` on runs queued for over
  2 minutes are re-enqueued. Each category is capped at 100 rows per pass.

## Reproduction

Prerequisites: API, Postgres and Redis running, `INTERNAL_SERVICE_TOKEN`
set to the same value on the API and available to this script, and no
runner consuming yet.

```bash
bash scripts/verify-async.sh
```

The script signs up a throwaway user, saves a timer → AI `classify` workflow
with an offline AI connection, enables it and starts a manual run. It reads
the run back after 1.5 s (still `queued`, no runner has consumed it), spawns
`cargo run -- work` itself, and asserts the same run reaches `succeeded`
with `queued_at < started_at <= finished_at` in `GET /workflows/{id}/runs`
and in Postgres `workflow_runs`/`run_steps`. Set `MANAGE_RUNNER=0` to only
create the queued run and start your own runner afterwards; set
`PG_CONTAINER` to skip or rename the optional psql cross-check.

## Observed evidence

`bash scripts/verify-async.sh` on 2026-12-29 (API + Postgres + Redis up, no
runner running at start):

```text
run: 01a2c319-c86a-72e3-9c33-75b00caea104 first_status=queued after_1_5s=queued
runner: spawned (none was consuming)
run: 01a2c319-c86a-72e3-9c33-75b00caea104 status=succeeded
  step trigger: succeeded
  step classify_1: succeeded
history: queued_at=2026-12-29T18:39:36.554Z started_at=2026-12-29T18:39:39.001Z finished_at=2026-12-29T18:39:39.102Z
succeeded queued=2026-12-29 18:39:36.554+00 started=2026-12-29 18:39:39.001+00 finished=2026-12-29 18:39:39.102+00
0 trigger succeeded
1 classify_1 succeeded
```

The run row and its two step rows existed in Postgres before any runner
started; the runner only consumed the already-queued job.

## Verification

```bash
bash scripts/verify-async.sh
cd packages/backend-nestjs
pnpm exec jest src/queue --runInBand
```

| Check | Proves |
|---|---|
| `workflow.queue.spec.ts`, `workflow.queue.redelivery.spec.ts` | job-id dedupe; a failed BullMQ job is redelivered, not skipped (5 tests pass) |
| `verify-async.sh` | run persists `queued` with no consumer, then completes on the same run id once a runner starts |
| `pnpm --filter backend-nestjs build` | planner, queue and internal API compile |

## Limits

- **At-least-once delivery.** BullMQ retries (2 attempts, backoff) plus the
  repair cron can deliver the same step again. If a runner dies after the
  provider call but before submitting the result, the side effect can
  repeat; provider idempotency is ENG-RETRY's scope, not a queue guarantee.
- **Repair latency.** Lost wake-ups are only repaired on the 30-minute cron,
  in batches of 100 per category, and only when crons are enabled
  (`DISABLE_CRONS=1` disables the repair pass, as in tests).
- **Poll jobs carry no trace.** Step jobs include a trace carrier; poll
  payloads are `{ triggerId, dueAt }` only, although
  [architecture.md](../agents/architecture.md) documents a `trace` field for
  poll jobs.
- **One HTTP hop per step stays open for the action duration.** A slow
  provider holds the claim request open; stopping the API mid-action loses
  that attempt to the stale-lease path above.
- **Rate limiting is per runner process** (`RUNNER_CONCURRENCY`, default 4),
  not per job kind; the poll/step priorities only order the shared queue.
