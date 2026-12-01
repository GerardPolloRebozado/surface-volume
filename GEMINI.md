# Surface Volume — agent instructions

Read `AGENTS.md` at the repository root. It is the entry point and the source of
truth; this file is a short pointer for Gemini CLI.

Deep dives live in `docs/agents/`:

- `architecture.md` — API, planner, queue, runner, data model
- `workflow-engine.md` — graph, inputs, retries, triggers
- `adding-a-connector.md` — the connector recipe
- `credentials.md` — connections, encryption, `auth_expired`
- `frontend.md` — web/mobile parity and the contract
- `testing.md` — what to run
- `commands.md` — commands, ports, environment
- `troubleshooting.md` — known traps

Package guides: `packages/*/AGENTS.md`.

The short version:

1. Postgres is the source of truth; Redis only delivers jobs.
2. NestJS is the only planner; the Rust runner never parses the graph.
3. Credentials never reach a job, a log, `RunStep.inputs` or a URL.
4. No invented UI data; empty states are correct.
5. No comments in new code, no `any` in new TypeScript.
6. A behaviour change ships with a test that fails without it.
