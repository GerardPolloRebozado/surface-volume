# ADR 0034 — Corrective alternatives if scale or security requirements change

- Status: **Proposed**
- Date: 2026-12-31
- Deciders: the team

## Context

The current architecture — modular NestJS monolith as planner, BullMQ
per-step jobs, separate Rust runner process, Postgres as source of truth,
env-file keyring for encrypted credentials — was chosen for cost and
simplicity at project scale (see ADR 0010, ADR 0018, ADR 0032). This record
states, in advance, which corrective alternatives balance which constraints
better if those assumptions change, and what each would cost. None is
adopted now; each has a named trigger.

## Alternatives

### 1. Split the monolith into separately deployable services

- **Balances better:** independent scaling and deployment of the API, the
  planner and the runner's claim path; blast radius per deploy; team
  ownership per service.
- **Costs:** network hops and distributed tracing become load-bearing,
  transactions across user/workflow/run rows need a saga or eventual
  consistency story, and local development (one compose stack today) gets
  heavier.
- **Trigger:** separate scaling pressure (claim latency vs API latency) or
  more than one team deploying independently. The runner is already a
  separate process behind the internal API, so this split is incremental,
  not a rewrite.

### 2. Replace polling schedules with provider webhooks and queue-native delays

- **Balances better:** provider quota and hosting cost (no claim scan every
  15 s per trigger), event latency, and fewer wasted polls.
- **Costs:** provider coverage is uneven (some triggers are poll-only by
  design, e.g. new-mail search), webhook endpoints need signature
  verification, dedupe and replay handling per provider, and offline/local
  development loses the fake-server simplicity the polling seed uses.
- **Trigger:** a major provider cuts free-tier quota or rate-limits polling,
  or poll volume dominates the database load. BullMQ delayed jobs already
  carry poll self-scheduling (ADR 0010), so the migration is per-connector,
  not a redesign.

### 3. Envelope encryption with a managed KMS instead of the env keyring

- **Balances better:** security — key custody, rotation and access audit
  move to the cloud KMS; a compromised app host no longer automatically
  holds both data and the key that opens it (the residual risk recorded in
  `docs/security/encryption-at-rest.md`).
- **Costs:** cloud dependency and cost, local development needs a KMS
  emulator or injected test keys, and every decrypt path gains a network
  dependency and caching questions.
- **Trigger:** a security review or compliance requirement before
  production, or hosting on a platform whose KMS is already paid for. The
  keyring format (versioned keys, `*_enc` columns) was chosen so this swap
  changes key resolution, not ciphertext layout.

### 4. Adopt an existing workflow engine instead of the home-made planner

- **Balances better:** maintainability and reliability upstream (durable
  execution, scheduling and retry semantics maintained by others).
- **Costs:** the product's semantics — declared key paths, condition
  evaluation, AAD-bound credential resolution at claim time, template
  format v1 — would have to be re-expressed in the engine's model, and the
  runner/planner split (ADR 0010) would be re-litigated.
- **Trigger:** run/step volumes or correctness requirements (exactly-once
  side effects, long-running waits) outgrow what Postgres + BullMQ +
  repair-cron demonstrably handle. The repair cron and dead-letter store
  are the measurement points: if repair lag or duplicate executions become
  routine instead of exceptional, this alternative becomes live.

## Decision

Stay with the current architecture. Revisit this record when any trigger
fires; the first corrective step for each trigger is the smallest one
(per-connector webhooks before a scheduling rewrite, KMS behind the
existing keyring interface before any ciphertext change, service split
along the existing internal API boundary before any re-architecture).
