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

## Discovery

`GET /apps` is generated from the same `apps` array. Both clients render from
that response:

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

The web builder is a canvas rather than a form sequence; the choice and its
rejected alternatives are recorded in [ADR 0021](docs/adr/0021-canvas-builder.md).
