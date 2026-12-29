# Final demo workflow — four reactions and a condition

## Feature

- Common base: "at least four reaction nodes demonstrated", condition node,
  key-path data passing, deterministic missing values and dedupe.
- The workflow uses only built-in services and the offline deterministic AI
  model, so it runs on a clean stack with no provider credentials.

## Graph

```mermaid
flowchart LR
  T["timer.every_interval<br/>fired_at"] --> A1["AI classify_1<br/>bug / question / praise / spam"]
  A1 --> F["filter<br/>classify_1.confidence > 0.5"]
  F -->|match| A2["AI extract_2<br/>{{ classify_1.category }}"]
  A2 --> A3["AI classify_3<br/>{{ extract_2.severity }}"]
  A3 --> A4["AI extract_4<br/>{{ classify_3.category }}, {{ extract_2.summary }}"]
```

One trigger, one condition, four reaction nodes (`classify_1`, `extract_2`,
`classify_3`, `extract_4`), chained with `{{ }}` references to declared outputs
of previous nodes and `{{ trigger.fired_at }}`. The filter tests
`classify_1.confidence > 0.5`: the deterministic model returns `0.9` on a
keyword match and `0.5` when it falls back to a hash, so the condition is a
real gate, not a pass-through. Every save inserts an immutable
`WorkflowVersion`, and every run records the `version_id` it executed.

## Reproduction

Start the API and runner on a clean stack (datastores on 5433/6380), then:

```bash
bash scripts/verify-demo-workflow.sh
```

The script calls `pnpm --filter backend-nestjs run seed:demo`, which registers a
throwaway demo user, creates an offline AI connection, saves and enables the
workflow, starts a manual run, and polls `/runs/{id}` until it finishes. Sign in
to the web client with the printed email/password and open Run detail to see the
step history (or call `GET /runs/{id}` with the same token).

## Observed evidence

`bash scripts/verify-demo-workflow.sh` on 2026-12-29:

```text
run: 01a2c1d8-e089-7240-b40e-5fb9cd603b03 status=succeeded
  step trigger: succeeded
  step classify_1: succeeded
  step filter: succeeded
  step extract_2: succeeded
  step classify_3: succeeded
  step extract_4: succeeded
  final outputs: {"meta":{"model":"claude-opus-5-5","cached":false,
    "dryRun":false,"provider":"deterministic","inputTokens":96,
    "outputTokens":21,"promptVersion":"extract@1"},
    "origin":"The text mentions \"bug\".","outcome":"high","summary":"builder crash"}
```

The script then signs in as the demo user and confirms the run appears in
`GET /workflows/{id}/runs`, which is the same history the web client displays.

`{{ classify_1.category }}` carried `bug` into `extract_2`,
`{{ extract_2.severity }}` carried `high` into `classify_3`, and the final node
combined `{{ classify_3.category }}`, `{{ classify_1.reason }}` and
`{{ extract_2.summary }}`.

## Model, failure semantics and missing values

- **Validation:** `validateDefinition` checks node types, links, declared
  key paths and forward reachability; `assertRunnable` checks installed
  actions, credentials and trigger reachability before enable or run.
- **Planning:** `planContinuations` decides successors. A `filter` that does not
  match skips its body and continues at `subgraphExits`, so a false condition
  does not dead-end the workflow. A `branch` takes the first matching path;
  `delay` and `loop` add bounded delays and iterations.
- **Failures:** each step's `onError` policy is `stop` (default), `continue` or
  `retry` (bounded exponential backoff). Exhausted work is retained in
  `dead_letters` for inspection and replay; `WorkflowRun.status` distinguishes
  `failed`, `cancelled` and `succeeded`.
- **Missing values:** a `{{ node.key }}` path that resolves to nothing becomes
  `''` (empty string), never `undefined` and never a crash. A bare expression
  preserves the value's original type (object, array, number); text around an
  expression interpolates as a string. In a manual run `{{ trigger.* }}` is
  empty because no real trigger event occurred.
- **Dedupe:** `trigger_events` has a unique `(trigger_id, external_id)` pair.
  An event is inserted first with `ON CONFLICT DO NOTHING` and a job is enqueued
  only when the insert happened, so a redelivered event never starts a second
  run. The first poll of a polling trigger only seeds the cursor and emits
  nothing.

## Limits

- The four reactions are deterministic AI actions; connectors that call public
  providers need credentials and live network access.
- The timer's first scheduled fire is one interval (5 min) after enable; the
  verification uses a manual run to avoid waiting.
- The demo user is left in the database so run history is visible in the web
  client. It uses a synthetic `example.com` address and the offline key
  `offline-demo-key`, which grants access to nothing outside this deployment.
