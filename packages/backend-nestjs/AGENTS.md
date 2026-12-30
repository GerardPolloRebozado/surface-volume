# backend-nestjs

NestJS API, planner and the only writer of run state. Read the root `AGENTS.md`
first; this file is the package map.

## Layout

| Path | Contains |
|---|---|
| `src/main.ts` | Bootstrap, CORS, cookies, Swagger, OpenAPI file |
| `src/app.module.ts` | Module graph, mail, auth, telemetry, crons |
| `src/apps/` | Connector catalogue (`gmail`, `http`, `mastodon`) |
| `src/workflow/` | Definition, planner, inputs, executor, runs, controllers |
| `src/internal/` | Runner-facing claim/result routes and step transitions |
| `src/connections/` | Encrypted credentials, verification, SSRF guard |
| `src/triggers/` | Poll claim/submit, event dedupe, run creation |
| `src/scheduler/` | Cron that schedules and enqueues polls |
| `src/queue/` | BullMQ queue, job ids, telemetry |
| `src/auth/`, `src/users/` | Authentication, tokens, users |
| `src/hooks/` | Public webhook receiver |
| `src/telemetry/` | OTel setup, metrics, tracing, redaction |
| `prisma/` | Schema and migrations |

## Public API

| Route group | Auth |
|---|---|
| `/auth/*` | Public (sign-up, sign-in, refresh, verify) |
| `/apps` | JWT |
| `/connections` | JWT |
| `/workflows`, `/workflows/:id/*`, `/runs` | JWT |
| `/hooks/:token` | Public, app signature |
| `/health`, `/health/ready` | Public |
| `/internal/*` | `x-service-token` |

Controllers use DTO classes with `@ApiProperty` so the OpenAPI client has types.
A new route is not done until its DTO is in Swagger and the web/mobile clients
have a fetch helper.

## Conventions

- `type: commonjs`. Relative imports in DTO/controller files use `.js`; most other
  files use extensionless imports. Match the file you are editing.
- No comments in new code. Name things instead.
- No `any` in new code. `unknown` at the boundary, then validate.
- Time comes from `new Date()`, except where a function accepts `from` for tests.
- One module per domain; providers are injected, not imported as singletons.
- `prisma/schema.prisma` is the only schema. Never edit `src/generated/prisma`.
- Request DTOs are enforced by the global `ValidationPipe` (ADR 0025). A route
  with a validated body or query documents `@ApiInvalidRequest()`; a protected
  controller uses `@ApiAuthenticated()`; error responses use `ErrorResponseDto`.
  `pnpm test:openapi` fails when any of these is missing.

## Adding a route

1. Add the DTO in `<domain>.dto.ts`.
2. Add the method to the controller, with `@ApiOperation` and responses.
3. Add the service method; keep Prisma access in the service.
4. Add a `*.spec.ts` for the behaviour that can be tested without a database.
5. Update `packages/contract/types.ts` if the shape is used by a client.
6. Add the web helper in `packages/web/src/lib/` and the mobile call in
   `MobileApi.kt` if the screen needs it.

## Database changes

```bash
pnpm exec prisma migrate dev --name <what_changed>
pnpm exec prisma generate
```

- UUIDv7 ids, `timestamptz`, snake_case columns via `@map`.
- A migration is additive when possible. Destructive changes need a plan for
  existing rows.
- Update `docs/persistence.md` when a table or invariant changes.
- Empty tables for undelivered features are intentional; do not "clean them up".

## Run path

`RunsService.createFromEvent` writes the run and the first steps in one
transaction, then enqueues after commit. `StepRunnerService.claim` moves a step to
`running` and returns a plan; `result` writes the attempt, the step and the
successors in one transaction. Do not split those writes.

`ExecutorService` runs an action in-process only when it has no `plan`. The
default is the runner.

## Security

- Credentials are decrypted per use by `RunContextService`; never cache them.
- `assertSafeBaseUrl` before storing and before using a user-supplied URL.
- `x-service-token` on every internal route; never expose `/internal` publicly.
- Logs are redacted by `src/telemetry/redaction.ts`; do not rely on it as the only
  defense.

## Commands

```bash
pnpm start:dev
pnpm test
pnpm exec jest src/workflow
pnpm exec prisma generate
pnpm exec prisma migrate dev
pnpm build
```

## Definition of done

- The touched suite passes; new behaviour has a failing-before test.
- Swagger builds (`pnpm build`).
- No secret in inputs, logs, jobs or tests that use real values.
- Docs/ADR updated for an invariant or contract change.
