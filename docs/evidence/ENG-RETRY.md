# ENG-RETRY — Retries and idempotency

Design record: [ADR 0020](../adr/0020-retries-idempotency-dead-letters.md).

## Claim

A failed node is retried automatically a bounded number of times, with delays that
grow. A retried side-effecting call carries the same idempotency key every time.
Work that runs out of attempts lands in a dead-letter store, where it can be
inspected and replayed once the cause is removed.

## Retry policy (stated before any failure)

A node retries only when its **On error** setting in the builder is **Retry**.
Without it, the first failure is final. The policy is configuration:

| Setting | Per-node field (`onError`) | Default (env) | Bounds |
|---|---|---|---|
| Total attempts, first one included | `maxRetries` | `RETRY_MAX_RETRIES=3` | 1-10 |
| Delay before attempt 2 | `baseDelayMs` | `RETRY_BASE_DELAY_MS=1000` | 0-60000 |
| Cap on any delay | `maxDelayMs` | `RETRY_MAX_DELAY_MS=30000` | 0-3600000 |
| Growth factor | `multiplier` | `RETRY_MULTIPLIER=2` | 1-10 |

Delay before attempt `n + 1` = `min(baseDelayMs × multiplier^(n-1), maxDelayMs)`.
With the defaults: attempt 1 → wait 1 s → attempt 2 → wait 2 s → attempt 3 → dead letter.
A `429` with `Retry-After` uses that value instead, still capped by `maxDelayMs`.

Only `retryable` (`5xx`) and `rate_limited` (`429`, quota `403`) errors are retried.
`fatal` (other `4xx`) and `auth_expired` (`401`) fail at once, because repeating them
cannot succeed. Code: `packages/backend-nestjs/src/workflow/retry-policy.ts`.

## How retry, persistence and idempotence depend on each other

```mermaid
sequenceDiagram
  participant API as NestJS (planner)
  participant PG as Postgres
  participant Q as Redis (BullMQ)
  participant R as Runner
  participant P as Provider

  API->>PG: run_steps row (pending, idempotency_scope)
  API->>Q: job step:<id>:1
  Q->>R: deliver
  R->>API: claim
  API->>PG: effect_receipts for this scope?
  API-->>R: plan + Idempotency-Key per POST/PUT/PATCH/DELETE
  R->>P: call with Idempotency-Key
  P-->>R: 500
  R->>API: result retryable
  API->>PG: step_attempts row, step pending, next_attempt_at
  API->>Q: job step:<id>:2 (delay)
  Note over API,Q: last attempt failed
  API->>PG: step failed + dead_letters row (one transaction)
  Note over API: user fixes the cause, then POST /dead-letters/:id/replay
  API->>PG: retry run, copied succeeded steps, failed step pending with the same scope
  API->>Q: job for the replayed step
```

- **Persistence makes retry safe.** The attempt count, the reason and the time of
  the next attempt (`run_steps.next_attempt_at`) are committed before anything is
  enqueued. Redis only carries the wake-up. If Redis loses it, or BullMQ gives up on
  the job, the repair cron re-enqueues every due `pending` step from Postgres. A
  retry is never lost because a broker forgot it. Retrying depends on the stored
  step state, not on any feature of the broker.
- **Idempotence makes retry harmless.** The dangerous case is a call that succeeded
  at the provider but whose answer never came back (timeout, runner crash). The step
  is attempted again. Because the key is derived from the step's
  `idempotency_scope` and the call id, the second request carries the same
  `Idempotency-Key`, and a provider that honours it (Mastodon does) returns the
  first result instead of acting twice. When a step has already succeeded, its
  `effect_receipts` let the API answer a new claim for the same scope from the
  stored outputs, without calling the provider.
- **Persistence makes idempotence possible.** The scope is stored on the step and
  copied to a replayed step, so the key stays the same across retries, restarts and
  replays. A key held only in memory would change and protect nothing.
- **Dead letters close the loop.** When attempts run out, the step, its resolved
  inputs (no credentials) and its attempt log stay in `dead_letters`. A replay reuses
  the run's succeeded outputs, so earlier steps do not run again, and reuses the
  step's scope, so its own effect keeps its key.

### Duplicate window (what is not protected)

- Mastodon remembers an `Idempotency-Key` for about an hour. A replay later than
  that can publish a second status.
- The generic HTTP action sends the header, but the target server may ignore it.
- In a plan with several calls, if an early `POST` succeeded and a later call
  failed, the next attempt sends that `POST` again. It has the same key, so only the
  provider can deduplicate it.

## Live demonstration

Prerequisites: API, runner and web running (`pnpm dev:backend`, `pnpm dev:runner`,
`pnpm dev:web`), signed in at `http://localhost:4321`.

1. **State the policy.** Create a workflow with a manual trigger and an **HTTP
   request** action: method `POST`, URL `https://httpbin.org/status/500`. Under
   **Retry & error handling**, choose **Retry** and leave the defaults (3 attempts,
   1000 ms, ×2, 30000 ms max). Save.
2. **Provoke the failure.** Click **Run now**. Open the run in **Runs**: the HTTP
   step fails with `retryable`. In the database, three `step_attempts` rows show the
   delays: the first two have a `retry_after` about 1 s and 2 s after their
   `finished_at`, and the third has none.

   ```sql
   select attempt_no, status, error_kind, finished_at, retry_after
   from step_attempts where step_id = '<step id>' order by attempt_no;
   ```
3. **Inspect the dead letter.** The **Dead-letter queue** section of **Runs** lists
   the step with its attempts and error. `GET /dead-letters/:id` also returns its
   resolved inputs (no credentials) and the attempt log.
4. **Remove the cause.** In the builder, change the URL to
   `https://httpbin.org/status/200` and save. Replay uses the latest saved version
   by default (pass `versionId` to pin another one), so the fix applies.
5. **Replay.** Click **Replay** (or `POST /dead-letters/:id/replay`). A run with mode
   `retry` is created: the trigger is not executed again, its outputs are copied.
   The step succeeds, and the letter shows **Replayed**.
6. **Same key across attempts and the replay.** The key is
   `sv_<sha256(idempotency_scope, call id)>`, and the replayed step inherits the
   scope, so both steps sent the same `Idempotency-Key`:

   ```sql
   select id, run_id, status, idempotency_scope, effect_keys
   from run_steps where node_id = '<node id>' order by seq, run_id;
   ```

   To see the header on the wire, point the URL at a request inspector (any
   service that echoes request headers) before step 2.

## Verification

```bash
pnpm --filter backend-nestjs exec jest src/workflow/retry-policy src/workflow/idempotency \
  src/workflow/dead-letters src/workflow/dead-letter-settlement src/queue
pnpm --filter backend-nestjs build
pnpm build:web
cd packages/frontend-kmp && ./gradlew :shared:jvmTest
```

| Spec | Proves |
|---|---|
| `retry-policy.spec.ts` | bounds, growth, cap, `Retry-After`, which kinds retry |
| `idempotency.spec.ts` | stable keys per scope and call, only mutating methods, connector key kept |
| `dead-letters.service.spec.ts` | listing per user, replay copies succeeded steps and keeps the scope, input sanitising |
| `dead-letter-settlement.spec.ts` | a replayed letter becomes `replayed` |
| `workflow.queue.redelivery.spec.ts` | a failed BullMQ job is redelivered instead of being skipped |
