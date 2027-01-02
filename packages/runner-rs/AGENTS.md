# runner-rs

A BullMQ worker that executes exactly what the API plans. It has no database
access and no knowledge of the workflow graph.

Read `docs/agents/architecture.md` for the full path. This file is the package map.

## Files

| File | Contains |
|---|---|
| `src/main.rs` | Worker bootstrap, job dispatch, concurrency, job span |
| `src/client.rs` | Internal API client (`claim`, `result`, `poll`) |
| `src/executor.rs` | Plan execution, JSON paths, template substitution, status classification |
| `src/redaction.rs` | Masks credential-shaped keys and clips long strings |
| `src/telemetry.rs` | OTel setup, metrics, traceparent extraction |

## Job contract

Queue `workflow`, concurrency from `RUNNER_CONCURRENCY` (default `4`), two names:

```json
{ "name": "run-step", "data": { "stepId": "...", "attempt": 1, "trace": { "traceparent": "..." } } }
{ "name": "poll",     "data": { "triggerId": "...", "dueAt": "...", "trace": { "traceparent": "..." } } }
```

For each job:

1. `POST /internal/steps/:id/claim` (or `/triggers/:id/poll/claim`).
2. If the response has a `reason` or no `plan`, return it; do not call the provider.
3. Execute every call in the plan.
4. `POST .../result` (or `.../poll/submit`) with `status`, `outputs`, `errorKind`,
   `errorMessage`, `retryAfterMs`.

A `409` from the internal API is a normal outcome (already claimed, done), not a
failure. Any other non-2xx is an error and is retried by BullMQ.

## Execution rules

- Calls run in order. `outputs` are extracted with `$.path` selectors; `[*]`
  collects an array; `[n]` indexes.
- `forEach` repeats a call over an array from earlier outputs, with the item
  exposed as `as` (default `item`).
- `{{ path }}` in a URL, header or body resolves from earlier outputs; a missing
  path becomes an empty string. The regex is intentionally the same shape as the
  TypeScript resolver for simple paths.
- A non-success HTTP status stops the plan and reports `CallError`. Current
  classification:

| Status | Kind |
|---|---|
| `401` | `auth_expired` |
| `403` with a Gmail-style quota/rate-limit reason | `rate_limited` |
| any other `403` | `fatal` |
| `429` | `rate_limited` (with `Retry-After`) |
| `5xx` | `retryable` |
| anything else | `fatal` |

Treat the `403` mapping with care: a provider that uses `403` for throttling or a
missing optional scope will disable the connection. If you change it, change the
TypeScript side too and add a test.

## Security

- The plan contains bearer tokens. Never log a request, a header map or the whole
  plan.
- Use `redaction::redact_headers` / `redact_body` for anything that must be logged.
- Do not write the credential anywhere, do not store it between jobs, and do not
  add it to metrics or span attributes.
- `x-service-token` is a secret too; it is in the redaction list.
- Provider calls do not follow redirects and stop at `PROVIDER_TIMEOUT_MS` and
  `MAX_RESPONSE_BYTES`. NestJS validates plan URLs before they are enqueued.
- Before a call, the runner resolves the host and rejects private, loopback,
  link-local, multicast and reserved addresses. The request is
  then sent through a client pinned to those validated addresses
  (`prepare_request`), so DNS rebinding cannot redirect it.

## Telemetry

- `process_job` starts a `runner.job` span, parented by the job's `traceparent`.
- `client.rs` injects the current `traceparent` into the internal API request.
- Metrics: `runner.jobs.active`, `runner.jobs.total`, `runner.job.duration`,
  `runner.api.calls`, `runner.heartbeat`.
- `RUNNER_ID` is `service.instance.id`; keep it unique per replica.

## Tests

```bash
cargo test
cargo fmt
cargo clippy --all-targets
```

Add a unit test for every change to `executor.rs` or `redaction.rs`. A plan test
should use a fixed JSON value and assert the exact extracted output. There is no
database in this crate; a test that needs one belongs in the backend.

## Do not

- Read Postgres or import a Prisma client.
- Parse `links`, `filter`, `branch`, `loop` or `onError`. That is the planner's job.
- Decide retries. Report the error kind; the API decides.
- Add a provider-specific branch in Rust. Provider behaviour belongs in the
  connector's `plan`.
- Increase concurrency without measuring provider limits; scale with replicas.
