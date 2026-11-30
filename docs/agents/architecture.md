# Architecture

Surface Volume is four runtimes around one Postgres database. The API is the only
writer of run state; Redis only carries jobs; the runner only executes a plan it is
handed.

```mermaid
flowchart LR
  subgraph Clients
    W[Astro web<br/>packages/web]
    M[KMP app<br/>packages/frontend-kmp]
  end

  subgraph Backend
    API[NestJS API<br/>public REST + planner]
    S[ScheduleService<br/>cron every 15s]
  end

  PG[(PostgreSQL<br/>source of truth)]
  R[(Redis<br/>BullMQ workflow)]
  RUN[Rust runner<br/>concurrency 4]

  W -->|JWT cookie or bearer| API
  M -->|JWT bearer| API
  API <--> PG
  S -->|poll jobs| R
  API -->|run-step jobs| R
  API <--> R
  RUN -->|x-service-token| API
  RUN -->|provider HTTP| EXT[(Third-party APIs)]
```

## Responsibilities

| Runtime | Owns | Never does |
|---|---|---|
| NestJS | Public REST, validation, planning, all run/step writes, credential decryption, trigger scheduling, provider calls in `run` mode | Execute a plan over the network itself when `plan` exists |
| Runner | Claiming a step or poll, executing an `ActionPlan` with `reqwest`, reporting the result | Read Postgres, parse the graph, hold a credential longer than one request |
| Web | SSR fetch, React islands, forms rendered from the catalogue | Invent catalogue entries, tokens or run data |
| KMP | Android/desktop/iOS/web UI over the same API | Duplicate business rules that belong in `:core` or the API |
| Contract | Shared types and strict JSON fixtures | Be edited to make a test pass |

## One step, end to end

```mermaid
sequenceDiagram
  participant U as User
  participant API as NestJS
  participant DB as Postgres
  participant Q as Redis
  participant R as Runner
  participant P as Provider

  U->>API: POST /workflows/:id/run
  API->>DB: insert WorkflowRun + first RunStep (pending)
  API->>Q: enqueue run-step {stepId, attempt}
  Q->>R: job
  R->>API: POST /internal/steps/:id/claim
  API->>DB: pending -> running, decrypt credential, build plan
  API-->>R: { stepId, plan }
  R->>P: calls from the plan
  P-->>R: response
  R->>API: POST /internal/steps/:id/result
  API->>DB: transaction: StepAttempt + RunStep result + successor RunSteps
  API->>Q: enqueue successors (after commit)
```

Two properties follow from that order:

- A crash after the commit but before the enqueue leaves `pending` rows. The
  sweeper repairs them; the run is not lost.
- A retry is a new job id (`step:<id>:<attempt>`), so BullMQ cannot dedupe it into
  the previous attempt.

## Job protocol

Queue: `workflow`. Two names, two payload shapes:

```json
{ "name": "poll", "data": { "triggerId": "...", "dueAt": "...", "trace": { "traceparent": "..." } } }
{ "name": "run-step", "data": { "stepId": "...", "attempt": 1, "trace": { "traceparent": "..." } } }
```

Poll jobs use priority `1`, step jobs priority `5` (lower number runs first), two
attempts with exponential backoff. The runner sets concurrency `4`.

A payload contains ids and a trace parent. Nothing else. If you need more data in
the runner, the answer is a new field on the internal claim response, not a bigger
job payload.

## Internal API

All routes are `POST`, guarded by `x-service-token` (`InternalGuard`), and are not
part of the public contract:

| Route | Request | Response |
|---|---|---|
| `/internal/steps/:id/claim` | `{ attempt }` | `{ stepId, plan }` or `{ reason }` |
| `/internal/steps/:id/result` | `{ attempt, status, outputs, errorKind, errorMessage, retryAfterMs }` | run outcome |
| `/internal/triggers/:id/poll/claim` | `{ dueAt }` | `{ triggerId, plan }` or `{ reason }` |
| `/internal/triggers/:id/poll/submit` | `{ dueAt, outputs, errorKind, errorMessage, retryAfterMs }` | poll outcome |

`reason` is one of `not_found`, `disabled`, `leased`, `cancelled`,
`already_running`, `done`. A conflict is a normal answer, not an error.

Test-only or direct mode: an action without `plan` is executed in-process by
`ExecutorService` during `claim`. Production connectors should provide `plan` so the
runner does the network call and the API never blocks on a provider.

## Data model

`prisma/schema.prisma` is the source of truth. The tables that matter for a run:

| Table | Holds |
|---|---|
| `Workflow` | Name, status, current version pointer, owner |
| `WorkflowVersion` | Immutable JSONB definition snapshot |
| `WorkflowTrigger` | Enabled flag, cursor, lease, next run, connection |
| `TriggerEvent` | Deduped events, unique `(trigger_id, external_id)` |
| `WorkflowRun` | One execution, mode `live` or `manual` |
| `RunStep` | One node execution, status, inputs, outputs, retry policy result |
| `StepAttempt` | Append-only history of each attempt |
| `Connection` | Encrypted credentials, status, external account id |
| `ConnectorStoreEntry` | Per-workflow, per-node key/value state |

Statuses are enums in the schema; do not invent strings in code. `RunStep.status`
moves `pending → running → succeeded | failed | not_reached`; a retry moves it back
to `pending` with a new attempt. A failed step with `onError.continue` is stored as
`succeeded` so downstream nodes run.

## Trust boundaries

| Boundary | Rule |
|---|---|
| Browser/mobile → API | JWT. Public routes are marked `@Public()`. Cookies are accepted for the web. |
| API → third party | Credentials are decrypted per use. User-supplied base URLs pass `assertSafeBaseUrl`. |
| API → runner | Only over the internal API with `INTERNAL_SERVICE_TOKEN`. No credentials in Redis. |
| Runner → provider | It sees bearer tokens in the plan headers. It must never log request headers. |
| Provider → API | Webhooks arrive at `/hooks/:token`; the token selects the trigger and the app's `verify` checks the signature. |

## Observability

OpenTelemetry is the default: HTTP spans, BullMQ spans, step spans, and a
`traceparent` carried from enqueue to runner to internal API. Metrics live in
`src/telemetry/metrics.ts` and `runner-rs/src/telemetry.rs`. The local stack is in
`observability/` and `deploy/observability/`; Grafana is on `3001`.

When you add a queue or an external call, add a span and the trace propagation. A
run that cannot be followed across API → Redis → runner is not debuggable in
production.

## Decisions

Read the ADRs before changing a boundary:

- [`0003`](../adr/0003-postgresql-database.md) PostgreSQL
- [`0006`](../adr/0006-orm.md) Prisma
- [`0007`](../adr/0007-workflow-versioned-jsonb.md) versioned workflow JSONB
- [`0010`](../adr/0010-step-queue.md) one job per step, NestJS planner
- [`0011`](../adr/0011-connections-and-mastodon.md) connections and the Mastodon connector
- [`0012`](../adr/0012-observability.md) telemetry

A change to the queue contract, the planner split, auth or storage needs a new ADR,
not only a code change.
