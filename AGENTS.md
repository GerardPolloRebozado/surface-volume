# AGENTS.md

Entry point for AI coding agents. Read this, then the `AGENTS.md` of the package you
are touching. Deep dives: [`docs/agents/`](docs/agents/README.md).

## What this is

Surface Volume is an automation platform: connect an account, build a workflow on a
canvas, and it runs when a trigger fires. Connectors: **Mastodon** (full), **Gmail**
(polling triggers), **HTTP**.

## Runtimes

| Runtime | Path | Responsibility |
|---|---|---|
| NestJS API | `packages/backend-nestjs` | Public REST API, workflow planner, Postgres writes, queue producer, trigger scheduler |
| Rust worker | `packages/runner-rs` | Consumes BullMQ jobs, executes one plan per job, calls the internal API |
| Web | `packages/web` | Astro SSR shell + React islands (builder, services, runs) |
| Kotlin Multiplatform | `packages/frontend-kmp` | Android / desktop / iOS / web UI sharing `MobileApi.kt` |
| Contract | `packages/contract` | Cross-language types + JSON fixtures, decoded strictly by Kotlin tests |

## Invariants — breaking one of these is a bug, not a refactor

1. **Postgres is the source of truth; Redis only delivers.** A `RunStep` row is
   committed before its job is enqueued. A lost job must never lose a run.
2. **NestJS is the only planner.** The graph (`links`, `branch`, `filter`, `delay`,
   `loop`, `onError`, `{{ }}` substitution) is evaluated in TypeScript only. The Rust
   worker never reads Postgres and never parses the graph; it gets ids and one plan.
3. **Credentials never leave the encrypted blob** except into a plan sent over the
   internal API. Never in Redis, `RunStep.inputs`, URLs, logs or error messages.
4. **The app catalogue is code, not data.** Connectors are declared in
   `packages/backend-nestjs/src/apps/*`; `GET /apps` serialises that code. Adding a
   connector is a TypeScript change, never a database seed.
5. **Workflow definitions are immutable.** Every save inserts a new
   `WorkflowVersion`; rows are never updated in place.
6. **Trigger events are deduped** by the unique `(trigger_id, external_id)` pair:
   insert first, enqueue only when the insert happened.
7. **The first poll of a polling trigger only seeds the cursor.** It emits nothing.
   Do not "fix" that; it is what stops enabling a workflow from replaying history.
8. **`auth_expired` means the credential is dead.** It disables the connection and
   its triggers (`markCredentialRejected`). Map `401` (and genuine
   missing-permission errors) to it — never rate limits or transient failures.
9. **Delivery is at-least-once.** Use provider idempotency keys where the provider
   has them; document the duplicate window where it does not.
10. **User-supplied base URLs go through `assertSafeBaseUrl`** (SSRF guard,
    `SEC-SSRF`). `ALLOW_PRIVATE_EGRESS=1` is a local-only escape hatch.
11. **`DISABLE_CRONS=1` in tests and CI.** Without it, `ScheduleModule.forRoot()`
    starts polling real triggers against the shared Redis.

## Do not

- Invent UI data. Every user-facing value comes from the API or is an honest empty
  state. Hardcoded service lists, fake run counts and "needs reconnecting" banners
  were removed on purpose.
- Add a DB row, JSON file or fixture to make a screen look full.
- Add graph or credential logic to the Rust worker.
- Store tokens, passwords or keys in git, logs, job payloads or `RunStep.inputs`.
- Commit `openapi.json`, `packages/api-client-*`, `src/generated/prisma`, `dist/`,
  `build/` or `.env`.

## Setup

```bash
pnpm install
cp .env.example .env                                   # compose stack (root)
cp .env.example packages/backend-nestjs/.env           # API (run from the package)
```

Edit the backend `.env` for a local (non-container) run:

```dotenv
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/surface_volume
REDIS_HOST=localhost
REDIS_PORT=6380
JWT_SECRET=<long random value>
INTERNAL_SERVICE_TOKEN=<shared with the runner>
CONNECTION_KEY=<openssl rand -base64 32>
```

Start datastores, then migrate (Prisma reads `packages/backend-nestjs/.env`):

```bash
docker compose -f deploy/datastores/docker-compose.yml up -d
pnpm --filter backend-nestjs exec prisma migrate dev
```

`devenv.nix` is an optional Nix shell that provides Postgres on `5432` and Redis on
`6379` (role `root`, password `root`) if you prefer no Docker. Create the
`surface_volume` database first and point `DATABASE_URL` at it.

## Commands

| Task | Command |
|---|---|
| API dev | `pnpm --filter backend-nestjs run start:dev` |
| API build + run | `pnpm build:backend && pnpm --filter backend-nestjs run start:prod` |
| Backend tests | `pnpm test:backend` |
| One backend suite | `pnpm --filter backend-nestjs exec jest src/apps/mastodon` |
| Prisma client | `pnpm --filter backend-nestjs exec prisma generate` |
| Migration | `pnpm --filter backend-nestjs exec prisma migrate dev` |
| Web dev (`:4321`) | `pnpm dev:web` |
| Web build | `pnpm build:web` |
| Runner | `cd packages/runner-rs && cargo run -- work` |
| Runner tests | `cd packages/runner-rs && cargo test` |
| Kotlin core tests | `cd packages/frontend-kmp && ./gradlew :core:jvmTest` |
| Android debug APK | `cd packages/frontend-kmp && ./gradlew :androidApp:assembleDebug` |
| Regenerate API clients | `bash scripts/generate-api-client.sh` (starts the API if needed) |
| Full stack | `docker compose -f deploy/app/docker-compose.yml up -d --scale runner=3` |
| Observability | `docker compose -f deploy/observability/docker-compose.yml up -d` |

Ports: API `8080`, web `4321`, datastores `5433`/`6380` (compose) or `5432`/`6379`
(local/devenv), Grafana `3001`.

Full matrix and environment variables: [`docs/agents/commands.md`](docs/agents/commands.md).

## Where to make a change

| Change | Start here |
|---|---|
| Add/fix a connector action or trigger | `packages/backend-nestjs/src/apps/<app>/` → [recipe](docs/agents/adding-a-connector.md) |
| Add a connector | `src/apps/<name>/` + register in `src/apps/index.ts` + ADR |
| Workflow semantics (branch, filter, loop, retry) | `src/workflow/planner.ts`, `definition.ts`, `conditions.ts` |
| New node type | `workflow.types.ts` → `definition.ts` → `planner.ts` → web `Builder.tsx` → mobile `BuilderScreen.kt` → `packages/contract/types.ts` |
| API route | `*.controller.ts` + `*.dto.ts` (Swagger) → web `src/lib/` → mobile `MobileApi.kt` |
| Schema or migration | `packages/backend-nestjs/prisma/` + `docs/persistence.md` |
| Web screen | `src/pages/*.astro` (SSR fetch) + `src/routes/*.tsx` (island) + `src/lib/*` |
| Mobile screen | `packages/frontend-kmp/shared/.../screens/dashboard/` |
| Queue or internal protocol | `src/queue/`, `src/internal/`, `packages/runner-rs/src/` |
| Telemetry | `src/telemetry/`, `packages/runner-rs/src/telemetry.rs`, `observability/` |

## Conventions

- **TypeScript:** explicit types on exported APIs, DTO classes for Swagger, no `any`
  in new code. New code carries no explanatory comments — use names, types and tests.
- **Tests:** `*.spec.ts` next to the file. A behaviour change needs a test that would
  fail without it.
- **Formatting:** Prettier (`.prettierrc`: single quotes, trailing commas).
- **Branches:** `NN-type-slug` (issue number + slug), e.g. `101-mastodon-connection`.
- **Commits:** match recent history. `feat: :sparkles: add x` (gitmoji) and
  `fix(gmail): classify send failures` are both in use. Lowercase, imperative, one
  logical change per commit.
- **PRs:** what changed, why, how it was tested, risks. Add an ADR under `docs/adr/`
  when you change an invariant, the queue contract, auth or storage. Include a
  mermaid diagram for a new flow.
- **Docs:** behaviour and invariants belong in `docs/`; the source of truth for the
  schema stays `prisma/schema.prisma`.

## Definition of done

1. Build and test the packages you touched (see `docs/agents/testing.md`).
2. New behaviour covered by a test that fails without the change.
3. No secret reaches a log, error string, Redis payload or `RunStep.inputs`.
4. Docs/ADR updated when an invariant, contract or user-visible flow changed.
5. The PR body lists the exact commands you ran and their result.

## Known traps

| Symptom | Cause | Fix |
|---|---|---|
| `Property X does not exist on PrismaClient` | stale generated client (gitignored) | `prisma generate` |
| `Must use import to load ES Module` in `app.controller.spec.ts` | pre-existing Jest/CJS + `@nestjs/testing` mismatch | unrelated; ignore unless you are fixing it |
| `EADDRINUSE :8080` | another API process | stop it; one API per port |
| Web page compiles but types are wrong | `astro build` does not type-check React islands | run `tsc --noEmit` in `packages/web` if in doubt |
| Trigger never fires | workflow is `draft`, cursor not seeded, or interval not elapsed | enable it, wait one poll, then generate a real event |
| Connection test returns `ok` without calling the provider | the app has no `verify` hook | implement `verify` (see connector recipe) |
| `ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL` | the known failing suite above | check the failing suite name before blaming your change |

More: [`docs/agents/troubleshooting.md`](docs/agents/troubleshooting.md).
