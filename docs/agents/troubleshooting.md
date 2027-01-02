# Troubleshooting

Symptom → cause → what to do. If a fix becomes routine, add it to the setup or
commands doc instead.

## Build and tooling

| Symptom | Cause | Fix |
|---|---|---|
| `Property 'x' does not exist on type 'PrismaClient'` | The generated client is gitignored and stale | `pnpm --filter backend-nestjs exec prisma generate` |
| `Must use import to load ES Module` / `exports is not defined in ES module scope` in CI | Prisma 7 client emits `import.meta.url`; Nest emits CommonJS and Node re-parses it as ESM | Known CI issue. If you touch it, pin the module format consistently; otherwise do not claim CI is green |
| `app.controller.spec.ts` fails with an ESM/Jest error | Pre-existing `@nestjs/testing` + generated client mismatch | Unrelated. Name it in the PR; do not delete the test |
| `astro build` succeeds but a `.tsx` prop is wrong | Astro does not type-check React islands | `pnpm --filter surface-web exec tsc --noEmit` |
| `pnpm install` skips a native build | `allowBuilds` in `pnpm-workspace.yaml` | Add the package there, not a one-off `--ignore-scripts` |
| `pnpm-lock.yaml` gains a `packages/api-client-ts` importer | Client generation/build side effect | Revert that hunk; the client is gitignored |
| Rust build cannot find `openssl` | Missing `pkg-config`/OpenSSL headers | Install them; `devenv.nix` exports `PKG_CONFIG_PATH` |

## Startup

| Symptom | Cause | Fix |
|---|---|---|
| `EADDRINUSE :8080` | Another API or a stale `node dist/main` | `lsof -i :8080`, kill it; one API per port |
| API starts, `/health/ready` is red | Postgres or Redis unreachable | Check `DATABASE_URL`, `REDIS_HOST`, `REDIS_PORT` |
| `P1001: Can't reach database server` | Compose uses `5433` on the host, the container uses `5432` | Local backend: `localhost:5433`. Inside Compose: `postgres:5432` |
| `CONNECTION_KEY must be 32 bytes` | Key is missing, not base64, or the wrong length | `openssl rand -base64 32`, no quotes/newlines |
| `INTERNAL_SERVICE_TOKEN is not set` (runner) | Runner has no token | Set the same value as the API |
| Internal calls return `401` | Token mismatch between API and runner | Compare the two env values exactly |
| Web shows the sign-in page after login | `ACCESS_COOKIE` missing or expired | Check the `Set-Cookie` from `/auth/sign-in`; access tokens are 15 min, refresh exists |
| Browser requests hit the wrong host | `PUBLIC_BACKEND_URL` vs `BACKEND_URL` | Browser uses `PUBLIC_*`; SSR uses `BACKEND_URL` |
| Connect or another island action returns `Unauthorized` on Cloud Run | The session cookie is on the web host; a direct browser call to the API host does not send it | Browser calls go through `/api/backend`; SSR still uses `BACKEND_URL` |

## Workflows do not run

| Symptom | Cause | Fix |
|---|---|---|
| Workflow is saved but nothing happens | Status is `draft`, or it was never enabled | `POST /workflows/:id/enable`; check `status` |
| Enabled, but the first poll does nothing | The first poll only seeds the cursor | Wait one interval, then create a real event |
| Poll never fires within a minute | Scheduler runs every 15s; minimum interval is 15s; `next_run_at` may be null | Wait, then inspect `workflow_triggers.next_run_at` |
| Manual run has empty `{{ trigger.* }}` | Manual runs synthesize trigger data | Expected. Test trigger payloads with a live event |
| Run stays `queued` | No runner, or Redis is not the same instance | Start the worker; check `REDIS_URL` |
| Step stays `running` | Runner died after claim; lease not released | The stale-step sweeper resets it; check runner logs |
| Trigger says `leased` | Another poll holds the 60s lease | Wait; if stuck, clear `lease_until` after confirming no runner |
| Webhook returns 200 but no run | Bad signature, unknown token, or event deduped | Check the app `verify` and `trigger_events` |
| Duplicate runs on one event | The provider sent different ids for the same object | Make `event.id` stable in `map`/`parse` |

## Connections

| Symptom | Cause | Fix |
|---|---|---|
| "This account is already connected" | Same `(user, app, externalAccountId)` | Use the existing connection or disconnect it |
| Two connections for one account | The app has no `verify`, so the id is a random UUID | Implement `verify` |
| Test returns `ok` without contacting the provider | The app has no `verify` hook | Implement `verify` |
| Connecting fails with "must point to a public host" | SSRF guard rejected a private/local URL | Use the public instance; `ALLOW_PRIVATE_EGRESS=1` only locally |
| Connecting fails with "must use https" | A localhost/http instance | Local only: `ALLOW_PRIVATE_EGRESS=1` and an `http` URL |
| Trigger disabled after one run | A step returned `auth_expired` | Reconnect; check whether a `403` was misclassified as expired |
| Gmail stops after about an hour | Access tokens expire and no refresh is implemented | Re-paste a token; do not map expiry to `auth_expired` without a refresh path |

## Connector behaviour

| Symptom | Cause | Fix |
|---|---|---|
| Rate limit disables the workflow | `429`/`403` mapped to `auth_expired` | Map throttling to `rate_limited` with `retryAfterMs` |
| Action says "executed by the worker" but no call happens | The action has only a `plan` and the step ran in-process | Run it through the runner, or add `run` |
| `{{ node.field }}` is empty | The field is not in `outputs`, or the node id is wrong | Check the plan `outputs` and the definition |
| Duplicate post on retry | No idempotency key | Add `Idempotency-Key: <runId>:<nodeId>` where the provider supports it |
| Subject/header mojibake | Raw non-ASCII in an email header | Encode the header (RFC 2047) before sending |
| Token appears in logs | The connector logs the request or the credential | Remove it; use the redaction helpers |

## Frontend

| Symptom | Cause | Fix |
|---|---|---|
| Services list is empty | No connections, or the SSR fetch failed | Check the API and the error banner; empty is valid |
| App names/icons missing on mobile | The catalogue has no entry for that `appId` | Add the app; the UI falls back to the id |
| Kotlin test fails on an unknown key | The fixture gained a field the DTO does not know | Update `core/Models.kt` and the DTO; do not loosen `ignoreUnknownKeys` |
| Android cannot reach the API | Emulator host is `10.0.2.2`, not `localhost` | Set `SURFACE_VOLUME_API_BASE_URL` or `-Psurface.api.baseUrl` |
| Web build cannot resolve `@contract`/`@backend` | Path alias changed | Check `astro.config.mjs` and `tsconfig.json` |
| Dark mode has invisible text | A color was added to one palette only | Define both palettes |

## Observability

| Symptom | Cause | Fix |
|---|---|---|
| No traces | OTLP endpoint unreachable; exporter fails quietly | Start the collector; check `OTEL_EXPORTER_OTLP_ENDPOINT` |
| Runner spans are separate traces | `traceparent` not propagated | Keep the `trace` field in the job payload and the header in the internal API |
| Logs contain a token | A logger dumps headers or the credential object | Redact before logging; never `JSON.stringify(ctx)` |

## When you are stuck

1. Reproduce with the smallest unit: a Jest test, a `cargo test`, or a direct
   `curl` against the API.
2. Read the row in Postgres (`workflow_runs`, `run_steps`, `workflow_triggers`)
   and the job in Redis. The database says what the planner believed.
3. Check the API log, then the runner log, then the provider response.
4. If the fix changes an invariant, write the ADR first. A workaround that hides a
   broken boundary will come back.
