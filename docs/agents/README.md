# Agent docs

Deep dives for AI coding agents working on Surface Volume. Start at the root
[`AGENTS.md`](../../AGENTS.md); come here when the task needs more than the entry
point.

| Document | Read it when |
|---|---|
| [`architecture.md`](architecture.md) | You need the whole request/run path, or you are changing a boundary |
| [`workflow-engine.md`](workflow-engine.md) | You are touching scheduling, planning, inputs, retries or run state |
| [`adding-a-connector.md`](adding-a-connector.md) | You are adding or fixing an app, action or trigger |
| [`credentials.md`](credentials.md) | You are touching connections, auth, encryption or the `auth_expired` path |
| [`frontend.md`](frontend.md) | You are changing web or mobile UI, or both |
| [`testing.md`](testing.md) | You need to know what to run, or what a passing change looks like |
| [`commands.md`](commands.md) | You need exact commands, ports or environment variables |
| [`troubleshooting.md`](troubleshooting.md) | Something does not start, fire, type-check or connect |

## Reading paths

**Fix a connector bug.** `AGENTS.md` → [`adding-a-connector.md`](adding-a-connector.md) →
the app folder → [`testing.md`](testing.md).

**Change what a workflow can do.** `AGENTS.md` → [`workflow-engine.md`](workflow-engine.md)
→ `src/workflow/` → both UI guides in [`frontend.md`](frontend.md).

**Change the API or the schema.** [`architecture.md`](architecture.md) →
[`frontend.md`](frontend.md) → [`testing.md`](testing.md). Every new field reaches
the contract, the web client, the Kotlin client and the fixtures.

**Add a service.** [`adding-a-connector.md`](adding-a-connector.md) →
[`credentials.md`](credentials.md) → ADR under `docs/adr/`.

## Non-negotiables

These are repeated everywhere because they are the ones that break silently.

1. No invented UI data. If the API returns nothing, show the empty state.
2. No credential in Redis, a job payload, `RunStep.inputs`, a URL, a log or an error
   message.
3. No graph or credential logic in `packages/runner-rs`.
4. No `any` in new TypeScript, no comments in new code.
5. A behaviour change ships with a test that fails without it.

## What "done" means here

Run what you touched, read the output, and paste the command and result into the PR.
A green type-check is not a test. A unit test that never talks to Postgres is not a
proof that a run works. See [`testing.md`](testing.md) for the minimum per area.
