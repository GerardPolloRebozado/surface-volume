# Copilot instructions

Surface Volume is an automation platform: NestJS API + planner, Rust BullMQ
runner, Astro web, Kotlin Multiplatform mobile, shared contract fixtures.

The full guide is `AGENTS.md`; deep dives are in `docs/agents/`. Read them before a
non-trivial change.

## Hard rules

- Postgres is the source of truth. A run/step row is committed before its job is
  enqueued.
- NestJS is the only planner. Never read Postgres or parse the graph in
  `packages/runner-rs`.
- Credentials never go in Redis, a job payload, `RunStep.inputs`, a URL, a log or
  an error message. They travel only in an internal plan.
- No invented UI data. Hardcoded service lists, fake counts and demo rows in
  production screens are bugs.
- New code has no comments and no `any` in TypeScript.
- Every behaviour change needs a test that fails without it.

## Where things are

| Change | Start |
|---|---|
| Connector action/trigger | `packages/backend-nestjs/src/apps/<app>/` |
| Graph semantics | `src/workflow/planner.ts`, `definition.ts`, `conditions.ts` |
| Queue/runner protocol | `src/queue/`, `src/internal/`, `packages/runner-rs/src/` |
| Connections/auth | `src/connections/`, `docs/agents/credentials.md` |
| Web | `src/pages/*.astro` + `src/routes/*.tsx` + `src/lib/*` |
| Mobile | `packages/frontend-kmp/shared/.../screens/dashboard/` |
| Contract | `packages/contract/types.ts` + `fixtures/*.json` |

## Verify

```bash
pnpm test:backend
pnpm build:backend
pnpm build:web
cd packages/runner-rs && cargo test
cd packages/frontend-kmp && ./gradlew :core:jvmTest
```

`src/app.controller.spec.ts` has a pre-existing ESM failure; name it in the PR, do
not delete it. ESLint is misconfigured repo-wide; use Prettier.
