# How to contribute a connector

A connector is TypeScript data in `packages/backend-nestjs/src/apps/<id>/`. The
engine, the web client, the mobile client and the `GET /apps` discovery document
are not edited when a service is added.

## The contract

| Type | File | Purpose |
|---|---|---|
| `AppDefinition` | `src/workflow/catalogue.types.ts` | id, name, auth, verify, triggers, actions |
| `ActionDefinition` | `src/workflow/actions.types.ts` | key, inputs, outputs, sample, `run` or `plan` |
| `TriggerDefinition` | `src/workflow/triggers.types.ts` | polling, webhook or schedule behaviour |
| `InputField` / `OutputField` | `src/workflow/fields.types.ts` | declarative form fields and published keys |
| `AuthDefinition` | `src/workflow/auth.types.ts` | auth shape and verification |

Actions and triggers are registered in the app definition. Nothing is loaded
dynamically and no database row describes a connector.

## Add a service

1. Create `src/apps/<id>/` with:
   - `<id>.app.ts` — the `AppDefinition`;
   - `<id>.client.ts` — credential reading, provider HTTP and `verifyCredential`;
   - `<id>.parse.ts` — pure payload-to-event/output mapping;
   - `<id>.outputs.ts` — shared `OutputField[]` and samples;
   - `actions/` and `triggers/` when there is more than one;
   - `*.spec.ts` next to the code.
2. Import the app in `src/apps/index.ts` and add it to `apps`.
3. Run:
   ```bash
   pnpm --filter backend-nestjs exec jest src/apps/<id> src/apps/index.spec.ts
   pnpm build:backend
   ```
4. Check `GET /apps` includes the app, its actions, triggers and fields.

That is the whole change. Do not edit `apps.controller.ts`, `apps.dto.ts`, the
web Builder, the mobile screens or `packages/contract`.

## Validation and execution

`validateDefinition` checks ids, node types and links. `assertRunnable` checks
that the trigger and actions exist in the registry, that authenticated actions
have a credential, and that every node is reachable from the trigger.

An action may implement `plan(ctx)` or `run(ctx)`:

- `plan` returns an `ActionPlan` of HTTP calls. NestJS validates every URL with
  `src/connections/plan-egress.ts` before returning the plan, and the Rust runner
  executes the calls. This is the production path.
- `run` executes in the API during claim. Use it only for pure computation.

A polling trigger implements `plan(ctx)` and `map(outputs, ctx)`. The first poll
stores a cursor and emits nothing. Every later poll emits only newer events and
uses a stable provider id as the dedupe key. A webhook trigger implements
`verify`, `parse` and, when needed, `subscribe`/`unsubscribe`.

Credentials stay in the encrypted `Connection` row. They reach a plan only as
headers over the internal API. Never place them in a URL, a job payload, a run
step, a log or a fixture.

## Control nodes

A workflow is not only connectors. The engine also provides four **control
nodes**: `filter`, `branch`, `delay` and `loop`. They are not apps, not registered
in `src/apps/index.ts`, and they need no credentials. They are part of the graph
data and are handled by `definition.ts` and `planner.ts`.

| Node | Purpose | Required fields |
|---|---|---|
| `filter` | Continue only when a condition holds. On a miss, planning resumes at the exits of the skipped subgraph. | `conditions: Condition[][]` — outer array is OR, inner array is AND |
| `branch` | Take the first path whose conditions hold. Links out of a branch carry `fromPath`. | `paths: { name, conditions }[]` |
| `delay` | Pause before the successors run. | `forMs` (number) or `until` (ISO timestamp) |
| `loop` | Repeat its body once per item, then continue at the subgraph exits. | `items` — a key path to a list, e.g. `n1.items` |

A `Condition` uses `left`, `op` and optional `right`:

```ts
{ left: 'n1.status', op: 'eq', right: 'ok' }
```

`left` is a key path (`nodeId` then dot-separated keys), not a `path` field. The
operators are `eq`, `neq`, `gt`, `lt`, `contains`, `exists`, `not_exists` and
`regex`. Only `{{ nodeId.key }}` expressions are resolved; there are no function
calls or array indexes in the TypeScript path resolver.

Example graph fragment:

```json
{
  "nodes": [
    { "id": "n1", "type": "action", "appId": "gmail", "actionKey": "send_email", "credentialId": "...", "inputs": {} },
    { "id": "n2", "type": "filter", "conditions": [[{ "left": "n1.message_id", "op": "exists" }]] },
    { "id": "n3", "type": "branch", "paths": [
      { "name": "yes", "conditions": [[{ "left": "n1.subject", "op": "contains", "right": "urgent" }]] },
      { "name": "no", "conditions": [] }
    ] },
    { "id": "n4", "type": "delay", "forMs": 60000 },
    { "id": "n5", "type": "loop", "items": "n1.attachments" }
  ],
  "links": [
    { "id": "l1", "from": "trigger", "to": "n1" },
    { "id": "l2", "from": "n2", "to": "n3" },
    { "id": "l3", "from": "n3", "fromPath": "yes", "to": "n4" },
    { "id": "l4", "from": "n4", "to": "n5" }
  ]
}
```

In the **web Builder**, open `+` and pick Filter, Branch, Delay or Loop. Drag a
port from the previous node to the new one; a branch link stores its path name in
`fromPath`. The right-hand panel edits `left`/`op`/`right`, `forMs`/`until` or
`items`. `Save` runs `validateDefinition`, and `Test` runs the graph without a
provider call when the nodes allow it. The **mobile Builder** currently supports
action nodes only; control nodes are web-only.

## Add a new control node type

Control nodes are engine code, so this is a larger change than adding a
connector. Touch these files in order:

1. `src/workflow/workflow.types.ts` — extend the `WorkflowNode` union and define
   the node's fields.
2. `src/workflow/definition.ts` — validate the new `type` and its fields, and
   reject unknown fields on save.
3. `src/workflow/planner.ts` — add a branch in `planContinuations` describing
   what runs next, including how the node exits.
4. `src/internal/step-runner.service.ts` only when execution needs new runtime
   behaviour beyond planning.
5. `packages/contract/types.ts` — add the node type so both clients compile.
6. `packages/web/src/routes/Builder.tsx` — add a palette entry, a canvas card
   and a configuration panel; add the strings to `packages/web/src/i18n/{en,fr}.ts`.
7. `packages/frontend-kmp/.../BuilderScreen.kt` if mobile should edit it.
8. `docs/agents/workflow-engine.md` and an ADR under `docs/adr/` explaining the
   semantics and the alternatives rejected.

Add a test that fails without the change: a definition using the new node must
save, plan and execute, and an invalid definition must be rejected. Re-run
`pnpm test:backend`, the OpenAPI test and both client builds.

## Discovery

`GET /apps` is generated from the same `apps` array, and so is the public
`GET /about.json` discovery document. Both clients render from the `/apps`
response:

- web Services renders `auth.fields`;
- web Builder renders `actions`, `actionFields`, `triggers` and `triggerFields`;
- mobile Services renders `auth.fields`;
- mobile Builder lists action keys.

A new action or trigger with existing field types therefore appears in the
clients without a client change. A new field type, node type or visual treatment
does require client work.

## Trivial node for the defence

This procedure adds one action and proves the engine is unchanged. Run it on a
temporary branch, demonstrate the discovery document, then remove the files.

Create `src/apps/demo/demo.app.ts`:

```ts
import type { ActionDefinition, AppDefinition } from '../../workflow';

const pingAction: ActionDefinition = {
  key: 'ping',
  name: 'Ping',
  description: 'Returns a fixed value.',
  inputFields: [{ key: 'value', label: 'Value', type: 'string', required: true }],
  outputFields: [{ key: 'value', label: 'Value', type: 'string' }],
  sample: { value: 'pong' },
  async run(ctx) {
    return { value: String(ctx.inputs.value ?? '') };
  },
};

export const demoApp: AppDefinition = {
  id: 'demo',
  name: 'Demo',
  auth: { type: 'none' },
  triggers: {},
  actions: { [pingAction.key]: pingAction },
};
```

Add two lines to `src/apps/index.ts`:

```ts
import { demoApp } from './demo/demo.app';
```

and add `demoApp` to the `apps` array.

Run:

```bash
pnpm --filter backend-nestjs exec jest src/apps/index.spec.ts
pnpm build:backend
```

Then start the API and request `GET /apps`. The `demo` app and its `ping`
action are present. The diff touches only the new folder and `apps/index.ts`;
no engine, schema, client or payload-shape file changed.

## Rule

If adding a connector requires editing a file outside `src/apps/` and
`src/apps/index.ts`, the connector is using a capability the catalogue does not
express. Stop and add that capability to the interface first, with an ADR.

Adding a control node is different: it is deliberately an engine change. Follow
the ordered list above, keep the public discovery shape unchanged, and cover the
new semantics with tests and an ADR.
The web builder is a canvas rather than a form sequence; the choice and its
rejected alternatives are recorded in [ADR 0021](docs/adr/0021-canvas-builder.md).
