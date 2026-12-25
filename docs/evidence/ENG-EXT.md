# ENG-EXT — Extensible connectors

## Feature

- Identifier: `ENG-EXT`
- Claim: a new service, action or trigger is added as TypeScript data in the
  connector folder and one registration line. The engine, the discovery payload
  shape and both clients stay unchanged.

## Interface

`AppDefinition`, `ActionDefinition`, `TriggerDefinition`, `InputField` and
`OutputField` are declared in `src/workflow/`. They cover validation, execution,
auth, declared inputs and declared outputs. `HOWTOCONTRIBUTE.md` documents the
procedure and includes a trivial action an evaluator can add during the defence.

## Observed evidence

| Criterion | Evidence |
|---|---|
| One documented interface | `HOWTOCONTRIBUTE.md` maps each contract type to its file |
| Startup registration | `src/apps/index.ts` exports the `apps` array; `AppsController` serialises it |
| No dynamic loading | No plugin loader, no runtime import of third-party connector code |
| Adding a service does not change the engine | `ccd0bce` added Discord in 13 files: the new app folder, ADR/evidence docs, and two catalogue files. No engine, client, schema or contract file changed |
| Adding more actions/triggers does not change the engine | `03b2c5c` added three actions and two triggers in 13 files: the new node files, their specs, the app definition and ADR. No engine or client file changed |
| Registering existing code is a two-file change | `e9f7b9a` added Drive to the catalogue in 2 files, 10 insertions |
| Discovery shape unchanged | `GET /apps` and the public `GET /about.json` both serialise `AppCatalogueDto`; the Discord and Drive commits did not touch `apps.dto.ts` |
| New nodes appear in `about.json` | `AboutController` maps the built-in `apps` array through the same `toAppCatalogueDto` helper; no second catalogue and no payload-shape change |
| Clients need no change | The Discord commit touched no file under `packages/web` or `packages/frontend-kmp`; both clients render from `GET /apps` |
| Trivial node on demand | `HOWTOCONTRIBUTE.md` gives a complete `demo.ping` action and registration diff |

## Reproduction

```bash
bash scripts/verify-eng-ext.sh
git show --stat ccd0bce
git show --stat 03b2c5c
git show --stat e9f7b9a
pnpm --filter backend-nestjs exec jest src/apps/index.spec.ts
pnpm --filter backend-nestjs exec jest src/apps/about.controller.spec.ts
pnpm build:backend
```

With the API running, `GET /apps` lists Discord with four actions and three
triggers, and Drive with two triggers. The response shape is
`AppCatalogueDto[]` for every app. The unauthenticated `GET /about.json` returns
`{"schema_version": "1.0", "generated_at": ..., "services": [...]}` with the
same per-app shape; `curl -s http://localhost:8080/about.json | jq '.services[] | {id, actions, triggers}'`
shows the identifiers a client discovers without hard-coding them.

## Final verification

`bash scripts/verify-eng-ext.sh` on 2026-12-21, with the API and Postgres running:

| Check | Result |
|---|---|
| `index.spec.ts` + `about.controller.spec.ts` | 9 tests pass (Node 26 used locally for `require(esm)` support) |
| `GET /about.json` | `schema_version: 1.0`, 12 built-in services |
| `GET /apps` with a JWT | 12 apps, same ids as the public payload |
| Payload parity | `ids_match: true`; all 12 services expose `triggerFields` and `actionFields` |
| No second catalogue | both payloads come from `src/apps/index.ts` through `toAppCatalogueDto` |

The script registers a throwaway user only to obtain a JWT and deletes that user
at the end. The public payload needs no session.

## Limits

- `InputField.type` is a fixed union. A genuinely new field type needs an
  interface change and client work.
- The mobile graph Builder now renders declared `actionFields`/`triggerFields`
  and control nodes; the earlier "mobile lists keys only" limit is resolved.
  A genuinely new field type still needs interface and client work.
- A connector that needs a new node kind (not action/trigger) changes the graph
  type and the planner, which is outside this feature.
