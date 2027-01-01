# Testing

The test strategy is layered: pure logic is unit-tested, the cross-language
contract is decoded strictly, the runner is tested in Rust, and the served
OpenAPI document is checked in CI. There are no committed smoke scripts. Nothing
replaces running the app.

## What to run

| Area touched | Minimum |
|---|---|
| `src/workflow/*` | `pnpm --filter backend-nestjs exec jest src/workflow` |
| An app connector | `pnpm --filter backend-nestjs exec jest src/apps/<id>` |
| Connections / crypto / egress | `pnpm --filter backend-nestjs exec jest src/connections` |
| Queue, scheduler, internal guard | the matching `jest src/<dir>` |
| Anything backend-wide | `pnpm test:backend` |
| Runner | `cd packages/runner-rs && cargo test` |
| Web | `pnpm build:web`, plus `pnpm --filter surface-web exec tsc --noEmit` |
| Contract / mobile models | `cd packages/frontend-kmp && ./gradlew :core:jvmTest` |
| Android compile | `./gradlew :androidApp:assembleDebug` |

`pnpm test:backend` sets no `DISABLE_CRONS`; the unit suites do not start the app,
so this is only a risk if you add an integration suite that boots `AppModule`. If
you do, set `DISABLE_CRONS=1`.

## Known baseline

Run backend tests through `pnpm test` (it sets `NODE_OPTIONS=--experimental-vm-modules`).
Calling `jest` directly fails `app.controller.spec.ts` and `poll-claim-settings.spec.ts`
with `Must use import to load ES Module`.

Lint is `pnpm --filter backend-nestjs run lint:check` (ESLint flat config in
`eslint.config.mjs`, Prettier enforced through it). `lint` is the same with `--fix`.

## Pull request CI

`.github/workflows/magic_action.yml` runs on every pull request. Any failing step fails the check.

| Job | Steps |
|---|---|
| `backend` | `lint:check`, `pnpm test`, `pnpm build` |
| `openapi` | Postgres + Redis services, `prisma migrate deploy`, `test:openapi`, then client generation |
| `kotlin` | `:androidApp:lintDebug`, `:core:jvmTest :shared:jvmTest`, `:androidApp:assembleDebug` |

`test:openapi` (`test/openapi.e2e-spec.ts`) boots `AppModule`, serves the document
built by `src/openapi.ts` (the same one `main.ts` serves) and compares it with the
routes Nest actually registered and with what they actually answer. ts-jest runs the
`@nestjs/swagger` compiler plugin with the options from `nest-cli.json`
(`test/swagger-plugin-transformer.js`), so the test sees the same document as
`nest build`. It fails when:

- a registered route is missing from the document, the document lists a route that
  does not exist, two handlers share a method and path, or a route is hidden with
  `@ApiExcludeController`/`@ApiExcludeEndpoint` without being in
  `EXCLUDED_FROM_OPENAPI` (only `/internal/*`, which the runner calls);
- a route in `CLIENT_ROUTES` disappears;
- an operation has no summary, an undeclared path parameter, a success status other
  than the one the handler sends (`@HttpCode`, else 201 for POST, 200 otherwise), a
  2xx body without a concrete schema (a bare `{ type: object }` counts as none), or an
  error response without a schema;
- a route that is not `@Public()` lacks bearer security and an `ErrorResponseDto`
  401, or a `@Public()` route declares bearer security; a `RolesGuard` route lacks
  a 403;
- a route whose `@Body()` or `@Query()` class has validation rules does not
  document a 400;
- a real call answers with a status the operation does not document, or with a body
  that does not match the documented schema. Validation is strict: a property the
  server returns but the schema does not declare fails (`test/openapi-schema.ts`).
  Calls cover every protected route anonymously (401), every admin route as a
  non-admin (403), the signed-in reads, unknown ids (404), invalid bodies and
  queries (400), and a workflow lifecycle with a manual run, so the run
  endpoints are checked with real rows.
  The test signs up a throwaway user and erases it through `POST /gdpr/erasure`.

Protected controllers use `@ApiAuthenticated()` (`src/common/`); error responses use
`ErrorResponseDto`. Add a route to `CLIENT_ROUTES` when a client starts calling it.

Client generation: the old `build.yml` was removed in `c472b86`. The `openapi` job
replaces it: it starts the built server, fetches `/api-json`, runs
`scripts/generate-api-client.sh` and uploads `openapi.json`, `api-client-ts` and
`api-client-kt` as the `api-clients` artifact. The script is unchanged for local
use. The job publishes no images or releases.

## Backend tests

- Live next to the code as `*.spec.ts`.
- `ts-jest`, `rootDir: src`. Import the unit directly; do not boot Nest unless the
  test is about wiring.
- Time is injected where it matters (`next-run`, retries); do not sleep.
- Provider calls are faked by replacing `global.fetch` (see
  `gmail.testing-spec.ts`) or by asserting the `plan` output. No live network.
- A cursor test must cover: first poll emits nothing and stores the cursor; second
  poll emits only newer items; the same item twice is deduped by `id`.

A good backend test asserts a behaviour, not an implementation detail:

```ts
expect(await service.claim(stepId, 1)).toEqual({ reason: 'already_running' });
```

not `expect(updateMany).toHaveBeenCalledTimes(1)`.

## Runner tests

`cargo test` covers the executor and helpers. The hot spots are:

- JSON path extraction (`$.items[*].id`);
- template substitution and its empty-string fallback;
- status classification (`429` vs `5xx` vs `401`);
- redaction of headers and bodies before logging.

If you change `executor.rs`, add a test with a concrete plan and a fake response.
The runner has no database; a test that needs Postgres is in the wrong package.

## Contract and mobile

`packages/frontend-kmp/core/src/commonTest/.../ContractTest.kt` decodes every
fixture with `ignoreUnknownKeys = false`. It also checks relational invariants:

- every workflow list projection matches its graph;
- every node has an inbound link;
- every `lastRun` matches the corresponding run fixture;
- branch paths and statuses are the ones the server writes.

When you change an API shape, update `packages/contract/types.ts` and the fixtures
in the same commit. A fixture edited only to make a test pass is a contract bug.

`:core` also builds the fixture Kotlin source from `contract/fixtures/*.json`. If a
fixture is missing or malformed, the Gradle task fails before the test does.

## Web

`astro build` compiles the SSR pages but does not type-check the React islands.
Run `tsc --noEmit` in `packages/web` when you change a `.tsx` or a prop type. There
is no browser-based visual test suite in the repo; do not claim a visual check you
did not do. SSR HTML can be inspected with `curl` against `pnpm dev:web`.

## End-to-end and smoke

No smoke scripts are committed. The scripts that exist are operational helpers,
not end-to-end tests:

| Script | Use |
|---|---|
| `scripts/scan-secrets.sh` | gitleaks over the tree and full history |
| `scripts/check-logs-for-secrets.sh` | boot all three stacks with a dummy secret and grep the logs |
| `scripts/generate-api-client.sh` | regenerate the Kotlin and TypeScript clients from OpenAPI |
| `scripts/verify-ssrf.sh` | controlled loopback target + plan-validation rejection, with evidence under `/tmp/opencode/sec-ssrf` |
| `scripts/verify-auth.sh` | rate-limit replay with 429/Retry-After and audit evidence under `/tmp/opencode/sec-auth` |
| `scripts/verify-eng-ext.sh` | catalogue/discovery parity check with evidence under `/tmp/opencode/sec-eng-ext` |
| `scripts/check-env-example.sh` | fails when a source env var is absent from the root `.env.example` |
| `scripts/verify-gdpr.sh` | live export/erasure/retention flow with SQL checks, evidence under `/tmp/opencode/sec-gdpr` |
| `scripts/verify-templates.sh` | live export/tamper/import/use flow, evidence under `/tmp/opencode/sec-templates` |
| `scripts/verify-threat-model.sh` | threat-model SSRF replay and audit indicators, evidence under `/tmp/opencode/sec-threat` |
| `scripts/verify-backup.sh` | dump, destroy and restore a throwaway Postgres, evidence under `/tmp/opencode/sys-backup` |
| `scripts/verify-marketplace.sh` | live publish/search/share/import/use flow with two users, evidence under `/tmp/opencode/sec-marketplace` |

A PR that changes the runner or the queue should name the manual verification it
ran, or state why it could not run. The backend
[`seed:observability`](../../packages/backend-nestjs/package.json) and
`fake:http` scripts can drive a local stack without live provider credentials.

## What a passing change looks like

1. The new test fails on the old code. Prove it, then apply the change.
2. The touched package's full suite passes, not only the new file.
3. The build passes (`pnpm build:backend`, `pnpm build:web`, `cargo build`).
4. No new warning in the test output.
5. The PR lists the commands and the result, including the known failing suite if
   it appeared.

## Do not

- Skip a test to get green.
- Assert on log text.
- Use `sleep` to wait for a queue; inject the due time or call the handler.
- Add a live provider call to CI.
- Update a fixture without updating the type or DTO it represents.
