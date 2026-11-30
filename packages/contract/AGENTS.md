# contract

The cross-language API shape: `types.ts` for TypeScript, `fixtures/*.json` for the
Kotlin strict-decode tests. It is not a mock for production screens.

## Files

| File | Consumer | Rule |
|---|---|---|
| `types.ts` | Web (`@contract/types`), backend type parity | Change with the backend type |
| `fixtures/workflows.json` | `core/ContractTest` | `WorkflowListItem[]` |
| `fixtures/runs.json` | `core/ContractTest` | `WorkflowRun[]` |
| `fixtures/connections.json` | `core/ContractTest` | `ConnectionResource[]` |
| `fixtures/catalogue.json` | `core/ContractTest` | `AppCatalogueEntry[]` |
| `fixtures/account.json` | `core/ContractTest` | `Account` |
| `fixtures/stats.json` | `core/ContractTest` | `DashboardStats` |

`:core` generates `Fixtures.kt` from these files at build time. `DemoData.kt`
decodes them with `ignoreUnknownKeys = false`; an unknown field fails
`:core:jvmTest`.

## Changing the contract

1. Change the backend DTO/type first.
2. Update `types.ts` to match it.
3. Update every fixture that carries the changed shape.
4. Add or update the invariant in `ContractTest` if the change is relational.
5. Run:
   - `pnpm --filter surface-web exec tsc --noEmit`
   - `cd packages/frontend-kmp && ./gradlew :core:jvmTest`

Do not loosen `ignoreUnknownKeys`. Do not edit a fixture only to make a test pass:
the fixture is the sample of what the server returns, and the test is the alarm.

## Invariants the tests enforce

- workflow list projections (`services`, status, last run) agree with the graph;
- every node has an inbound link, and every workflow is runnable;
- every `lastRun` exists in `runs.json` and matches it;
- statuses and branch paths use the exact strings the server persists;
- relative time formatting matches the web behaviour.

## What not to add

- A fixture for a flow the backend cannot produce.
- A field that exists only in the fixture.
- Production demo data. The fixtures are test input, not seed data.

## Related

- `docs/agents/frontend.md` for how both clients consume this.
- `docs/adr/0007-workflow-versioned-jsonb.md` for the graph shape.
- `packages/backend-nestjs/src/workflow/workflow.types.ts` for the origin of
  `types.ts`.
