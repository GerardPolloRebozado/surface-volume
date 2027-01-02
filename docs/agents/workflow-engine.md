# Workflow engine

The graph is TypeScript data in Postgres. NestJS validates it, plans one node at a
time, and writes every result. The runner never sees the graph.

## Definition shape

`WorkflowVersion.definition` is a JSONB snapshot of:

```json
{
  "trigger": { "id": "trigger", "appId": "mastodon", "triggerKey": "new_mention", "credentialId": "...", "inputs": {} },
  "nodes": [
    { "id": "n1", "type": "action", "appId": "mastodon", "actionKey": "post_status", "credentialId": "...", "inputs": { "status": "Hi {{ trigger.content }}" }, "onError": { "strategy": "retry", "maxRetries": 3 } },
    { "id": "n2", "type": "filter", "conditions": [[{ "left": "n1.url", "op": "exists" }]] },
    { "id": "n3", "type": "branch", "paths": [{ "name": "yes", "conditions": [[]] }] },
    { "id": "n4", "type": "delay", "forMs": 60000 },
    { "id": "n5", "type": "loop", "items": "n1.items" }
  ],
  "links": [{ "id": "l1", "from": "trigger", "to": "n1" }]
}
```

A `Condition` is `{ left, op, right? }`; `left` is a key path such as
`n1.url`. `filter.conditions` and `branch.paths[].conditions` are arrays of
arrays: the outer array is OR, the inner array is AND. A branch link stores its
path name in `fromPath`. See `HOWTOCONTRIBUTE.md` for the UI steps and for the
full ordered list when adding a new node type.

Node types and fields live in `src/workflow/workflow.types.ts`. A new node type
touches, in order: `workflow.types.ts` → `definition.ts` (validation) →
`planner.ts` (continuations) → `step-runner.service.ts` if execution changes →
`packages/contract/types.ts` → web `Builder.tsx` → mobile `BuilderScreen.kt`.

## Validation

`validateDefinition` rejects a save when:

- the trigger lacks `id`, `appId` or `triggerKey`;
- `nodes` or `links` is not an array;
- a node type is not one of `action`, `filter`, `delay`, `branch`, `loop`;
- a link points at an id that is not the trigger or a node;
- a `filter` or `branch` node sits inside a branch path (reachable from a
  `branch` through a `fromPath` link), at any depth. Sequential chained
  conditions in the main flow are not nesting and stay valid;
- a `{{ node.key }}` path names an unknown node, a node that cannot reach the
  consumer through the links, or a key not declared by that node's outputs.

Declared keys come from `trigger.outputFields` and `action.outputFields`, or
from `instanceOutputs(inputs)` for nodes such as AI actions whose outputs depend
on configuration. A `loop` publishes `loopItem`. Nested keys after the first
segment are accepted, so `{{ extract.meta.cached }}` is valid when `meta` is a
declared output. A missing value at runtime still resolves to `''`.

`assertRunnable` is the second gate, used when a workflow is enabled or run:

- the trigger key is installed in `apps/index.ts`;
- every action key is installed;
- an action on an app with auth has a `credentialId`;
- every node is reachable from the trigger.

The catalogue, not the UI, decides which actions and fields exist. A node that
references an uninstalled action fails at save/enable time.

## Planning

`planContinuations(window, nodeId, context)` is the only place that decides what
runs next.

| Node | Behaviour |
|---|---|
| action / trigger | All successors, current iteration |
| filter | Matched: successors. Not matched: the exits of the skipped subgraph (`subgraphExits`) |
| branch | First matching path's successors (`fromPath = path.name`); no match means the branch stops |
| delay | Successors with `delayMs` (from `until` or `forMs`) |
| loop | Emits the body for the next iteration with `loopItem`; when the list is exhausted, emits the subgraph exits |

`context.values` is `outputsByNode`: a map of `nodeId → outputs` for every succeeded
step in the run. That is why a later node can write `{{ n1.url }}`.

`subgraphExits` is what keeps a false filter from dead-ending the workflow: it walks
the skipped body and continues at the first node outside it.

## Inputs and templating

`resolveInputs` (`src/workflow/inputs.ts`) resolves saved step inputs merged with
the node definition inputs, against `outputsByNode`.

- `"{{ n1.url }}"` alone preserves the value's type (object, array, number).
- `"Hello {{ trigger.content }}"` interpolates as a string.
- A missing path becomes `""`, never `undefined`, never an error.

Only `[\w.-]` paths are supported: `nodeId` first, then dot-separated keys. No
function calls and no array indexing in the TypeScript path resolver.

The runner has its own substitution for planned calls
(`\{\{\s*([\w.\[\]*]+)\s*\}\}` in `executor.rs`) because it executes a plan without
the run context. Keep both resolvers in mind: a syntax that works in the builder
must work in the runner.

## Execution modes

An `ActionDefinition` may provide `plan(ctx)` and/or `run(ctx)`.

- **Planned path (preferred).** `plan` returns `{ calls: [{ id, method, url,
  headers, body, outputs, forEach, as }] }`. NestJS decrypts the credential, puts it
  in the plan headers, and sends the plan to the runner. The runner executes it,
  extracts outputs with `$.path` selectors and reports back. This keeps long
  provider calls off the API event loop and keeps the API free of provider SDKs.
- **In-process path.** If an action has no `plan`, `ExecutorService` calls `run(ctx)`
  inside the API during claim. Use it for pure computation or a connector that
  cannot be expressed as HTTP calls.

Do not add a `run` implementation that duplicates `plan` unless the in-process path
is genuinely needed. Two implementations drift.

## Errors, retries and run status

`ActionError(message, kind, retryAfterMs?)` classifies a failure:

| Kind | Meaning | Effect |
|---|---|---|
| `retryable` | Transient (5xx, network) | Retried when `onError.strategy = retry` |
| `rate_limited` | Provider throttled | Retried with `retryAfterMs` |
| `auth_expired` | Credential is dead | Connection and its triggers are disabled |
| `fatal` | Bad input or permanent provider error | Not retried |

Defaults are conservative: no `onError` means `stop`; `retry` defaults to 3
attempts; the delay is `min(retryAfterMs ?? 2^(attempt-1) seconds, 30s)`.

`onError.continue` stores the step as `succeeded` with empty outputs so successors
run. It is not "ignore the error in the run summary" — the attempt row still records
the failure.

A run completes when no `pending` or `running` step remains
(`run-completion.ts`). A `stop` failure marks every remaining pending step
`not_reached`.

## Triggers

| Type | How it runs |
|---|---|
| `polling` | `ScheduleService` enqueues `poll`; the runner executes the plan; `TriggersService.submit` maps outputs to events |
| `webhook` | `POST /hooks/:token` → app `verify` → `parse` → `ingestEvents` |
| `schedule` | Same scheduler path, with a cron expression |

Polling rules that are easy to get wrong:

1. **First poll seeds the cursor and emits nothing.** `poll` writes the cursor and
   returns `[]`. This stops enabling a workflow from replaying history.
2. The minimum interval is 15 seconds because the scheduler runs `*/15 * * * *`.
3. `(trigger_id, external_id)` is unique. `ingestEvents` uses `ON CONFLICT DO
   NOTHING` and only creates runs for rows it actually inserted. Two runners may
   deliver the same event; the database decides.
4. A trigger holds a 60-second lease while polling. A second worker gets
   `{ reason: "leased" }` and does nothing.
5. A failure reschedules with exponential backoff capped at one hour and increments
   `consecutiveFailures`; the next success resets it.
6. `next_run_at = NULL` means "needs a schedule"; the per-minute cron fills it.

## Manual runs

`POST /workflows/:id/run` creates a run with synthesized trigger data. That is why
`{{ trigger.* }}` is empty in a manual run and populated in a live one. This is
intentional: a manual run proves wiring, not trigger payload shape. Do not "fix" it
by inventing a fake trigger event.

## Webhooks

`HooksService` resolves the token, finds the trigger, calls the app's
`WebhookTrigger.verify(req, secrets)` before parsing. A handshake response (for
example a provider subscription challenge) is returned verbatim. Ingestion uses the
same dedupe path as polling, so a retried webhook is safe.

## Where to change what

| Change | File |
|---|---|
| A node's successors | `src/workflow/planner.ts` |
| What a node accepts | `src/workflow/definition.ts` and `workflow.types.ts` |
| Template syntax | `src/workflow/inputs.ts` and `packages/runner-rs/src/executor.rs` |
| Step transition | `src/internal/step-runner.service.ts` |
| Run completion | `src/workflow/run-completion.ts` |
| Poll scheduling | `src/scheduler/schedule.service.ts`, `next-run.ts` |
| Event dedupe | `src/triggers/triggers.service.ts`, `event-id.ts` |
| Webhook auth | `src/hooks/hooks.service.ts` and the app's trigger |
