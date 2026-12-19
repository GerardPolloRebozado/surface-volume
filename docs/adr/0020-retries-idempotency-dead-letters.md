# ADR 0020 — Retries, idempotency keys and dead letters

- Status: **Accepted**
- Date: 2026-12-14
- Deciders: @gerardPolloRebozado

## Context

ADR 0010 made delivery at-least-once and left provider idempotency out of scope.
ENG-RETRY needs three things on top of it: bounded retries with growing delays that
are configuration, protection against a side effect happening twice when a step is
attempted again, and a place where exhausted work waits until someone replays it.

## Decision

- **The planner decides retries; Postgres records them.** On a failed result the API
  resolves the node's `onError` against the `RETRY_*` defaults. If the error is
  `retryable` or `rate_limited`, the strategy is `retry` and attempts are left, it
  writes a `step_attempts` row and puts the step back to `pending` with
  `next_attempt_at`, then enqueues attempt `n + 1` with that delay. The delay is
  `min(baseDelayMs * multiplier^(n-1), maxDelayMs)`, or the provider's `Retry-After`
  capped by `maxDelayMs`. The runner still never decides a retry.
- **Redis only delivers a retry.** If the delayed job is lost, the repair cron
  re-enqueues every `pending` step whose `next_attempt_at` is due. A job that BullMQ
  already moved to `failed` is redelivered (`job.retry`) instead of being skipped as
  a duplicate, so a transport failure cannot strand a step.
- **One idempotency scope per logical step.** A step gets an `idempotency_scope`
  (its id). Every retry of it, and every dead-letter replay of it, reuses the scope.
  Each `POST`/`PUT`/`PATCH`/`DELETE` call in a plan gets
  `Idempotency-Key: sv_<sha256(scope, callId)>` unless the connector set its own
  (Mastodon sends the scope). The same logical call therefore always carries the
  same key.
- **Effect receipts.** When a step succeeds, each side-effecting call is recorded in
  `effect_receipts` under `(scope, call_id)`. A claim whose calls are all recorded
  finishes from the stored outputs without calling the provider.
- **Dead letters.** A final failure writes a `dead_letters` row in the same
  transaction as the step. `POST /dead-letters/:id/replay` creates a `mode = retry`
  run that copies the succeeded steps, adds the failed step as `pending` with the
  original scope, and marks the letter `replaying`. It runs against the latest
  saved version unless a `versionId` is given, so a fix made in the builder applies;
  a version without the failed node is refused.
  Replay takes no input overrides: a node's own inputs take precedence over the
  inputs stored on a step, so an override would be silently ignored. To change a
  value, save a new version and replay. The letter becomes `replayed`
  when that step reaches a final status. A replay that fails again produces a new
  letter for the new step.

## Duplicate window

The key protects against a duplicate only when the provider honours it:

- Mastodon keeps `Idempotency-Key`s for about one hour. A retry or replay later than
  that can post again.
- The generic HTTP action sends the header, but an arbitrary endpoint may ignore it.
- In a plan with several calls, if an early `POST` succeeded and a later call
  failed, no receipt is written (the step failed). The next attempt resends the
  early call with the same key, and only the provider can deduplicate it.

## Consequences

- Delivery stays at-least-once; the duplicate window above is documented, not hidden.
- `run_steps` gains `next_attempt_at`, `idempotency_scope` and `effect_keys`;
  `dead_letters` and `effect_receipts` are new tables (`docs/persistence.md`).
- A step stranded by a transport failure is redelivered by the repair cron, which
  runs every 30 minutes, and keeps being redelivered while it stays `pending`.
