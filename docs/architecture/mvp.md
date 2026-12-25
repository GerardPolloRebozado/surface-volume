# MVP architecture note

Status: the 1 December 2026 hand-in, as planned in [PLAN.md:178](../organization/PLAN.md#L178).
This note records what the product is at MVP, which decisions the code embodies,
and what is deliberately left for the final product. Every claim about what
exists is linked to source; [FEATURE-STATUS.md](../FEATURE-STATUS.md) is the
per-feature status index and [catalogue.md](../organization/catalogue.md) holds
the acceptance text.

## Shape at a glance

```mermaid
flowchart LR
  W[Astro web] -->|JWT cookie| API[NestJS API<br/>REST + planner]
  M[KMP app] -->|JWT bearer| API
  API <--> PG[(PostgreSQL<br/>source of truth)]
  S[ScheduleService] -->|poll jobs| R[(Redis BullMQ)]
  API -->|run-step jobs| R
  RUN[Rust runner] -->|x-service-token| API
  RUN -->|provider HTTP| EXT[Third-party APIs]
  API -.-> OTel[Prometheus / Tempo / Loki / Grafana]
```

| Runtime | Owns | Never does |
|---|---|---|
| NestJS | Public REST, validation, planning, all run/step writes, credential decryption, hook scheduling | Execute a planned HTTP call itself; read the graph from the runner |
| Rust runner | Claim a step or poll, execute an `ActionPlan`, report the result | Read Postgres, parse the graph, keep a credential longer than one request |
| Web | SSR fetch, React islands, catalogue-driven forms | Invent catalogue entries, tokens or run data |
| KMP | Android/desktop/iOS/web UI over the same API | Duplicate business rules that belong to `:core` or the API |

The boundary is the reason a step is planned in TypeScript and executed in Rust:
the API owns the graph and the credentials; the runner only sees ids and one
plan. See [ADR 0010](../adr/0010-step-queue.md) and
[architecture.md](../agents/architecture.md).

## Workflow model

`WorkflowVersion.definition` is a JSONB snapshot of `{ trigger, nodes[], links[] }`
([workflow.types.ts:1](../../packages/backend-nestjs/src/workflow/workflow.types.ts#L1)).
Node types are `action`, `filter`, `delay`, `branch` and `loop`; a link carries an
optional `fromPath` so a branch selects its own successors. The model has **no cap
on the number of nodes** — `nodes` is an array — so the four-reaction final demo
does not need a schema change.

**Where JSONB stops and validation starts.** Postgres stores the snapshot but does
not interpret it. The immutability trigger in the
[init migration](../../packages/backend-nestjs/prisma/migrations/20261116000000_init/migration.sql)
refuses `UPDATE`, and every save inserts a new version
([workflow-crud.service.ts:120](../../packages/backend-nestjs/src/workflow/workflow-crud.service.ts#L120)).
Meaning is checked in TypeScript:

- `validateDefinition` ([definition.ts:26](../../packages/backend-nestjs/src/workflow/definition.ts#L26)) checks the trigger, unique node ids, a known node type, valid link endpoints and action keys.
- `assertRunnable` ([definition.ts:98](../../packages/backend-nestjs/src/workflow/definition.ts#L98)) checks that the trigger and actions are installed, that authenticated actions have a credential, and that every node is reachable from the trigger.
- `planContinuations` ([planner.ts:69](../../packages/backend-nestjs/src/workflow/planner.ts#L69)) is the only place that decides what runs next: filter true → successors, false → exits of the skipped subgraph; branch → first matching path with `branchTaken`; delay and loop as their names imply. Conditions and operators are in [conditions.ts:53](../../packages/backend-nestjs/src/workflow/conditions.ts#L53).

Two rules from the subject are **not yet enforced on save**: "at most one
condition / two successors / branches terminate and do not merge", and "a key
path to an undeclared key is rejected". A false `filter` deliberately continues
at the exits of the skipped subgraph, which can rejoin the chain. These are open
MVP gaps, recorded in [FEATURE-STATUS.md §2](../FEATURE-STATUS.md); they are not
hidden by the plan.

**Key paths and missing values.** `resolveInputs`
([inputs.ts:4](../../packages/backend-nestjs/src/workflow/inputs.ts#L4)) substitutes
`{{ node.key }}` from earlier node outputs; a single expression preserves the
value's type, an embedded expression interpolates as a string, and a missing path
becomes `''`. No user text is ever evaluated as code. The runner has its own
substitution for planned calls, so both resolvers must be kept in sync
([workflow-engine.md](../agents/workflow-engine.md)).

## Hooks, queue and at-least-once delivery

- `trigger_events` has a unique `(trigger_id, external_id)` pair. Ingestion uses `INSERT … ON CONFLICT DO NOTHING` and creates a run only for rows actually inserted ([triggers.service.ts:185](../../packages/backend-nestjs/src/triggers/triggers.service.ts#L185)).
- The first poll seeds the cursor and emits nothing, which stops enabling a workflow from replaying history. Implemented in each polling connector, e.g. [new-starred-email.trigger.ts:68](../../packages/backend-nestjs/src/apps/gmail/triggers/new-starred-email.trigger.ts#L68).
- The scheduler claims due triggers with `FOR UPDATE SKIP LOCKED` and a lease ([schedule.service.ts:107](../../packages/backend-nestjs/src/scheduler/schedule.service.ts#L107)); a repair pass re-enqueues work whose lease expired ([schedule.service.ts:154](../../packages/backend-nestjs/src/scheduler/schedule.service.ts#L154)).
- A run and its first steps are committed **before** the job is enqueued ([runs.service.ts:35](../../packages/backend-nestjs/src/workflow/runs.service.ts#L35)). Job ids are deterministic `step:<id>:<attempt>` and `poll:<trigger>:<due>` with two attempts and exponential backoff ([workflow.queue.ts:45](../../packages/backend-nestjs/src/queue/workflow.queue.ts#L45)). A lost job therefore delays a run; it cannot lose it.
- The runner claims through the internal API, executes the plan, and reports the result ([step-runner.service.ts:70](../../packages/backend-nestjs/src/internal/step-runner.service.ts#L70), [main.rs:103](../../packages/runner-rs/src/main.rs#L103)). Conflicts (`409`) are normal answers. Redis carries ids and a trace parent only — never a credential.
- Delivery is at-least-once, not exactly-once: a retry is a new job id and a side-effecting connector uses provider idempotency keys where available ([mastodon.client.ts](../../packages/backend-nestjs/src/apps/mastodon/mastodon.client.ts)). The duplicate window is documented in [ADR 0010](../adr/0010-step-queue.md).

Planned calls are validated before they leave NestJS
([plan-egress.ts:10](../../packages/backend-nestjs/src/connections/plan-egress.ts#L10),
[executor.service.ts:44](../../packages/backend-nestjs/src/workflow/executor.service.ts#L44)),
and the runner refuses redirects, private addresses and oversized responses.
Credentials are AES-256-GCM encrypted at rest
([connection-cipher.ts:3](../../packages/backend-nestjs/src/connections/connection-cipher.ts#L3)).

## What the MVP has

The eight catalogue features selected for 1 December
([PLAN.md:40](../organization/PLAN.md#L40)):

| Id | At MVP | Where to observe it |
|---|---|---|
| ENG-ADR | Demonstrable | [docs/adr/](../adr/), including the engine record [0007-workflow-versioned-jsonb](../adr/0007-workflow-versioned-jsonb.md) |
| ENG-ASYNC | Demonstrable | [queue](../../packages/backend-nestjs/src/queue/workflow.queue.ts), [runner](../../packages/runner-rs/src/main.rs), [ADR 0010](../adr/0010-step-queue.md) |
| ENG-EXT | Demonstrable | [HOWTOCONTRIBUTE.md](../../HOWTOCONTRIBUTE.md), [apps/index.ts:13](../../packages/backend-nestjs/src/apps/index.ts#L13), [evidence](../../docs/evidence/ENG-EXT.md) |
| SEC-SSRF | Demonstrable | [plan-egress.ts](../../packages/backend-nestjs/src/connections/plan-egress.ts), [executor.rs:353](../../packages/runner-rs/src/executor.rs#L353), [security note](../security/ssrf.md) |
| SYS-SECRETS | Scripts + evidence; CI gate only partially wired | [scan-secrets.sh](../../scripts/scan-secrets.sh), [check-logs-for-secrets.sh](../../scripts/check-logs-for-secrets.sh), [evidence](../../docs/evidence/SYS-SECRETS.md) |
| SYS-HEALTH | Partial: DB + Redis only | [health.controller.ts:21](../../packages/backend-nestjs/src/health/health.controller.ts#L21) |
| AI-PROMPT | Schema only: no prompt file or comparison command | [schema.prisma:726](../../packages/backend-nestjs/prisma/schema.prisma#L726) |
| SEC-DEPS | Absent — PR #139 was reverted | [#118](https://github.com/GerardPolloRebozado/surface-volume/issues/118) |

Common-base evidence: local auth
([auth.controller.ts](../../packages/backend-nestjs/src/auth/auth.controller.ts)),
service discovery ([apps.controller.ts](../../packages/backend-nestjs/src/apps/apps.controller.ts)),
workflow CRUD and immutable versions
([workflows.controller.ts](../../packages/backend-nestjs/src/workflow/workflows.controller.ts)),
web builder ([Builder.tsx](../../packages/web/src/routes/Builder.tsx)), mobile
monitoring ([DashboardScreen.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/DashboardScreen.kt)),
OpenAPI served and tested ([openapi.e2e-spec.ts](../../packages/backend-nestjs/test/openapi.e2e-spec.ts)),
and CI lint/test/build on pull requests
([magic_action.yml](../../.github/workflows/magic_action.yml)).

Missing at MVP: OIDC, EN/FR, both WCAG audit reports, a four-reaction demo, the
generic key-path/declared-output checks and a dependency-scanning gate. These are
listed rather than implied.

## What is left for the final product

The final milestone is 3 January 2027 ([PLAN.md:10](../organization/PLAN.md#L10)).
The selected work, with the tracking issue for each:

| Area | Issue | Starting point in this tree |
|---|---|---|
| OIDC login, EN/FR, WCAG audits, mobile APK from CI | [#143](https://github.com/GerardPolloRebozado/surface-volume/issues/143), [#144](https://github.com/GerardPolloRebozado/surface-volume/issues/144), [#145](https://github.com/GerardPolloRebozado/surface-volume/issues/145), [#146](https://github.com/GerardPolloRebozado/surface-volume/issues/146) | Local auth and one-language clients |
| AI-NODE, AI-PROMPT, AI-GUARD, AI-MULTIMODAL, AI-EVAL, AI-REVIEW | [#152](https://github.com/GerardPolloRebozado/surface-volume/issues/152), [#153](https://github.com/GerardPolloRebozado/surface-volume/issues/153), [#150](https://github.com/GerardPolloRebozado/surface-volume/issues/150), [#151](https://github.com/GerardPolloRebozado/surface-volume/issues/151), [#149](https://github.com/GerardPolloRebozado/surface-volume/issues/149), [#154](https://github.com/GerardPolloRebozado/surface-volume/issues/154) | Empty AI tables; node-type whitelist has no AI node |
| ENG-ADMIN, ENG-RETRY, ENG-TEMPLATES | [#155](https://github.com/GerardPolloRebozado/surface-volume/issues/155), [#159](https://github.com/GerardPolloRebozado/surface-volume/issues/159), [#160](https://github.com/GerardPolloRebozado/surface-volume/issues/160) | `users.role`, retry policy, `templates` table |
| SEC-AUTH, SEC-CRYPTO evidence, SEC-GDPR, SEC-THREAT | [#161](https://github.com/GerardPolloRebozado/surface-volume/issues/161), [#162](https://github.com/GerardPolloRebozado/surface-volume/issues/162), [#163](https://github.com/GerardPolloRebozado/surface-volume/issues/163), [#165](https://github.com/GerardPolloRebozado/surface-volume/issues/165) | Cipher implemented; no inbound rate limiting or evidence notes |
| SYS-BACKUP, SYS-K8S, SYS-OBS, SYS-RELEASE, SEC-DEPS | [#166](https://github.com/GerardPolloRebozado/surface-volume/issues/166), [#168](https://github.com/GerardPolloRebozado/surface-volume/issues/168), [#169](https://github.com/GerardPolloRebozado/surface-volume/issues/169), [#170](https://github.com/GerardPolloRebozado/surface-volume/issues/170), [#118](https://github.com/GerardPolloRebozado/surface-volume/issues/118) | Grafana stack and Compose exist; SYS-BACKUP dumps Postgres hourly; SYS-K8S and SYS-RELEASE shipped after MVP |
| Four-reaction demonstration and final evidence index | [#148](https://github.com/GerardPolloRebozado/surface-volume/issues/148), [#173](https://github.com/GerardPolloRebozado/surface-volume/issues/173) | Model supports any node count; seed has one action |

The final hand-in also needs the post-mortem, both audit reports, and one evidence
note per catalogue id ([PLAN.md:231](../organization/PLAN.md#L231)).

## Consequences carried into the final milestone

- At-least-once delivery means a side effect can repeat; provider idempotency keys and the dedupe table are the mitigation, not a guarantee.
- Save-time validation is narrower than the subject's structural rules. Tightening it can reject workflows that currently load, so it needs its own test pass.
- Tables for undelivered features are intentionally empty ([persistence.md](../persistence.md)); a table is not an implementation.
- Issue state is not evidence: #137 and #109 were delivered but left open; #53 and #55 were closed at planning time before the work existed ([FEATURE-STATUS.md §4](../FEATURE-STATUS.md)).
