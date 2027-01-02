# Commands, ports and environment

Everything here was taken from the repository. If a command changes, update this
file in the same PR.

## Prerequisites

| Tool | Used by |
|---|---|
| Node 24+ and pnpm 12 | backend, web |
| Rust stable (edition 2021) | runner |
| JDK 17+ and Android SDK | KMP, Android build |
| Docker + Compose | datastores, app stack, observability |
| PostgreSQL 16 and Redis 7 | local run without Docker (or `devenv`) |

## First setup

```bash
pnpm install
cp .env.example .env
cp .env.example packages/backend-nestjs/.env
```

For a local backend (not inside Compose), edit `packages/backend-nestjs/.env`:

```dotenv
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/surface_volume
REDIS_HOST=localhost
REDIS_PORT=6380
JWT_SECRET=replace-with-a-long-random-value
INTERNAL_SERVICE_TOKEN=change-me
CONNECTION_KEY=<openssl rand -base64 32>
CONNECTION_KEY_VERSION=1
```

Start datastores and migrate:

```bash
docker compose -f deploy/datastores/docker-compose.yml up -d
pnpm --filter backend-nestjs exec prisma migrate dev
```

The backend reads `packages/backend-nestjs/.env` through `ConfigModule` when run
from that directory. The Compose stack injects its own environment and overrides
`DATABASE_URL`/`REDIS_HOST` to the service names.

## Ports

| Service | Compose / local | Notes |
|---|---|---|
| API | `8080` | `PORT` |
| Web | `4321` | `pnpm dev:web` |
| Postgres | `5433` host → `5432` container | `POSTGRES_HOST_PORT`; devenv uses `5432` |
| Redis | `6380` host → `6379` container | `REDIS_HOST_PORT`; devenv uses `6379` |
| Grafana | `3001` | observability stack |
| Android emulator → host | `10.0.2.2:8080` | default mobile base URL |

Conflict: do not run compose datastores and `devenv up` at the same time unless you
use different ports. Two APIs on `8080` is the most common local failure.

## Root scripts

| Command | Does |
|---|---|
| `pnpm test:core` | `:core:jvmTest` |
| `pnpm dev:web` | Astro dev on 4321 |
| `pnpm build:web` | Astro production build |
| `pnpm build:backend` | `nest build` |
| `pnpm test:backend` | Jest |
| `pnpm generate:api-client` | `scripts/generate-api-client.sh` |
| `pnpm dev:redis` | Throwaway Redis container on 6379 |
| `pnpm dev:runner` | `cargo run -- work` in `packages/runner-rs` |

## Backend

Run from `packages/backend-nestjs/`:

| Command | Does |
|---|---|
| `pnpm start:dev` | Watch mode |
| `pnpm build` | Compile to `dist/` |
| `pnpm start:prod` | Run `dist/main` with OTel instrumentation |
| `pnpm test` | All Jest suites |
| `pnpm test:watch` | Watch |
| `pnpm test:cov` | Coverage to `../coverage` |
| `pnpm exec jest src/workflow` | One directory |
| `pnpm exec prisma generate` | Regenerate the client after a schema change |
| `pnpm exec prisma migrate dev` | Create/apply a migration |
| `pnpm exec prisma migrate status` | Check migration state |
| `pnpm exec prettier --write "src/**/*.ts"` | Format |

Swagger UI: `http://localhost:8080/api`; JSON: `/api-json`. `main.ts` also writes
`openapi.json` next to `dist/` on boot; it is gitignored.

## Web

Run from `packages/web/`:

| Command | Does |
|---|---|
| `pnpm dev` | Astro dev on 4321 |
| `pnpm build` | SSR build |
| `pnpm preview` | Serve the build |
| `pnpm exec tsc --noEmit` | Type-check TS/TSX |

`BACKEND_URL` is what the SSR server uses. Browser island calls go to same-origin
`/api/backend`, and that proxy uses `BACKEND_URL`. `PUBLIC_BACKEND_URL` is the
public API URL (OIDC callbacks, Android). In Compose, the SSR server talks to
`http://backend:8080` while `PUBLIC_BACKEND_URL` stays `http://localhost:8080`.

## Runner

```bash
cd packages/runner-rs
REDIS_URL=redis://127.0.0.1:6379 \
API_BASE_URL=http://localhost:8080 \
INTERNAL_SERVICE_TOKEN=change-me \
RUST_LOG=info \
cargo run -- work
```

| Command | Does |
|---|---|
| `cargo test` | Unit tests |
| `cargo build --release` | Release binary |
| `cargo fmt` | Format |
| `cargo clippy --all-targets` | Lints, if available |

Concurrency is fixed at `4` in `main.rs`. Scale horizontally with more runners, not
with a bigger number, unless you have measured the provider limits.

## Kotlin Multiplatform

Run from `packages/frontend-kmp/`:

| Command | Does |
|---|---|
| `./gradlew :core:jvmTest` | Contract + core tests |
| `./gradlew :shared:jvmTest` | Shared JVM tests |
| `./gradlew :androidApp:assembleDebug` | Debug APK |
| `./gradlew :desktopApp:run` | Desktop app |
| `./gradlew :webApp:wasmJsBrowserRun` | Web target, if configured |

The server address saved in the app (sign-in screen → Change, or Settings → Server
address) wins at runtime. Default Android base URL precedence at build time:

1. `-Psurface.api.baseUrl=...`
2. `SURFACE_VOLUME_API_BASE_URL` env var
3. `local.properties` value
4. `http://10.0.2.2:8080`

## Compose stacks

| Command | Stack |
|---|---|
| `docker compose -f deploy/datastores/docker-compose.yml up -d` | Postgres + Redis + hourly backup sidecar |
| `bash scripts/backup.sh` | On-demand dump under `backups/` |
| `bash scripts/restore.sh backups/<file>.dump` | Restore a dump and bring the app stack back |
| `docker compose -f deploy/app/docker-compose.yml up -d --scale runner=3` | API, web, runners, one-shot APK build |
| `docker compose -f deploy/app/docker-compose.yml run --rm --build mobile` | APK only → `dist/android/client.apk`, served at `http://localhost:4321/client.apk` |
| `docker compose -f deploy/observability/docker-compose.yml up -d` | OTel collector, Prometheus, Tempo, Loki, Grafana |

`deploy/app` expects an external network `surface-net`; the datastores stack creates
it. Start datastores first.

## Local helpers

| Script | Use |
|---|---|
| `bash scripts/scan-secrets.sh` | gitleaks over the working tree and full history |
| `bash scripts/check-logs-for-secrets.sh` | boots all three Compose stacks with a dummy secret and greps the logs |
| `bash scripts/generate-api-client.sh` | regenerates the Kotlin and TypeScript clients from OpenAPI |
| `bash scripts/verify-ssrf.sh` | demonstrates a reachable loopback target and the plan guard rejecting the same URL |
| `bash scripts/verify-auth.sh` | replays failed sign-ins to observe 429, Retry-After, attempt rows and the audit indicator |
| `bash scripts/verify-eng-ext.sh` | checks `/apps` and `/about.json` parity and the connector registration specs |
| `bash scripts/check-env-example.sh` | reports any source environment variable missing from the root `.env.example` |
| `bash scripts/verify-gdpr.sh` | registers a synthetic user, exports and erases it, then checks the database |
| `bash scripts/verify-templates.sh` | exports, tampers, imports and instantiates a template, then cleans up |
| `bash scripts/verify-threat-model.sh` | replays the SSRF chain and queries the detection indicators in `audit_logs` |
| `bash scripts/backup.sh` | writes a timestamped Postgres dump under `backups/` |
| `bash scripts/restore.sh backups/<file>.dump` | restores a dump; see `docs/evidence/SYS-BACKUP.md` |
| `bash scripts/verify-backup.sh` | dumps, destroys and restores a throwaway Postgres |
| `bash scripts/verify-marketplace.sh` | publishes, searches, unlists, imports by token and instantiates as a second user |

There is no `start-everything.sh`; start the stacks with the Compose commands
above, or run the processes directly as described in the root README.

The trigger probes `pnpm --filter backend-nestjs run try:gmail`, `try:drive` and
`try:calendar` take `GMAIL_TOKEN`, `DRIVE_TOKEN` and `CALENDAR_TOKEN` from the
environment. They are developer
helpers, not stack variables, and are deliberately absent from `.env.example`.

## Environment variables

### Backend

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | HTTP port |
| `DATABASE_URL` | required | Postgres connection |
| `REDIS_HOST` / `REDIS_PORT` | `localhost` / `6379` | BullMQ |
| `JWT_SECRET` | dev fallback | **Set a real value.** Access tokens are 15 min |
| `INTERNAL_SERVICE_TOKEN` | required | Runner → internal API |
| `CONNECTION_KEY` | required | 32-byte base64 AES key |
| `CONNECTION_KEY_VERSION` | `1` | Stored with each encrypted blob |
| `CONNECTION_KEYS_PREVIOUS` | empty | `version:key,...` retired keys, decrypt only; see `docs/security/encryption-at-rest.md` |
| `APP_URL` | `http://localhost:8080` | Verification link base |
| `GMAIL_USER` | unset | Gmail account that sends verification mail. Empty logs the link |
| `GMAIL_APP_PASSWORD` | unset | App password for `GMAIL_USER`. Required when `GMAIL_USER` is set |
| `MAIL_FROM` | `GMAIL_USER` | From header. Empty uses `GMAIL_USER`, then `Accounts <accounts@example.com>` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | placeholders | Gmail, Drive and Calendar connect and refresh. Redirect URI: `${APP_URL}/connections/oauth/callback` |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | placeholders | Spotify connect and refresh |
| `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` | placeholders | Twitch connect, validate and refresh |
| `NOTION_CLIENT_ID` / `NOTION_CLIENT_SECRET` | placeholders | Notion connect. Tokens do not expire |
| `DISABLE_CRONS` | `0` | `1` disables `ScheduleModule` |
| `ALLOW_PRIVATE_EGRESS` | `0` | `1` allows `http` and private base URLs; local only |
| `POLL_CLAIM_CRON` | `*/15 * * * *` | Scheduler tick for due polling triggers |
| `POLL_CLAIM_BATCH` | `100` | Triggers claimed per tick; any positive integer |
| `RETRY_MAX_RETRIES` | `3` | Default total attempts for an `onError: retry` node (1-10) |
| `RETRY_BASE_DELAY_MS` | `1000` | Default delay before the second attempt (0-60000) |
| `RETRY_MAX_DELAY_MS` | `30000` | Default cap for any retry delay (0-3600000) |
| `RETRY_MULTIPLIER` | `2` | Default growth factor between attempts (1-10) |
| `OTEL_*` | see `.env.example` | Traces, metrics, logs |

### Runner

| Variable | Default | Purpose |
|---|---|---|
| `REDIS_URL` | `redis://127.0.0.1:6379` | BullMQ |
| `API_BASE_URL` | `http://localhost:8080` | Internal API |
| `INTERNAL_SERVICE_TOKEN` | required | Must match the backend |
| `RUST_LOG` | `info` | Tracing filter |
| `RUNNER_CONCURRENCY` | `4` | Jobs in flight per runner process (1-64) |
| `PROVIDER_TIMEOUT_MS` | `30000` | Timeout for provider calls from a plan |
| `INTERNAL_API_TIMEOUT_MS` | `120000` | Timeout for internal claim/result calls |
| `MAX_RESPONSE_BYTES` | `5000000` | Largest accepted provider response body |
| `RUNNER_ID` | hostname | `service.instance.id` |
| `OTEL_*` | see runner README | Telemetry |

### Web

| Variable | Default | Purpose |
|---|---|---|
| `BACKEND_URL` | `http://localhost:8080` | SSR → API |
| `PUBLIC_BACKEND_URL` | `http://localhost:8080` | Public API URL for OIDC callbacks; browser app calls use `/api/backend` |
| `HOST` / `PORT` | `0.0.0.0` / `4321` | Standalone server |
| `CLIENT_APK_PATH` | `/apk/client.apk` | APK served at `/client.apk` |

### Backup

| Variable | Default | Purpose |
|---|---|---|
| `BACKUP_INTERVAL_SECONDS` | `3600` | Seconds between Compose sidecar dumps |
| `BACKUP_RETENTION_DAYS` | `30` | Dump files older than this are deleted |

## Secret checks

```bash
nix-shell -p gitleaks --run 'bash scripts/scan-secrets.sh'
bash scripts/check-logs-for-secrets.sh
```

The first scans the working tree and full git history with `.gitleaks.toml`. The
second boots the full stack from a dummy-secret env derived from `.env.example` and
asserts the secret never reaches container logs. Evidence and allowlist reasons:
`docs/evidence/SYS-SECRETS.md`. In CI, checkout with `fetch-depth: 0` and put
gitleaks on `PATH` for the first command; the second needs Docker and belongs in a
manual or nightly job, not the PR gate.

## First user

There is no seed script. Register through `/register` (or `POST /auth/sign-up`).
Sign-up sends the confirmation link through Gmail SMTP when `GMAIL_USER` and
`GMAIL_APP_PASSWORD` are set. Without those variables, `LogMailTransport`
prints the link to the API log. `POST /auth/sign-in` sets the access and
refresh cookies used by the web app.

## Regenerating API clients

```bash
bash scripts/generate-api-client.sh
```

It boots the API if needed, reads `openapi.json`, and generates
`packages/api-client-ts` and `packages/api-client-kt`. Both are gitignored. After a
run, check `pnpm-lock.yaml`: a build can add a `packages/api-client-ts` importer;
revert that line, it is not a real dependency.

## Release images

`.github/workflows/magic_action.yml` generates clients, then builds the three
images. Pull requests do not push. Push to `dev` or `main`, or
`workflow_dispatch`, publishes to GHCR. `dev` is pre-production. `main` is production.

- `dev` → Docker tags `dev` and the short SHA; git tag `dev` is moved
- `main` → Docker tags `production`, `latest`, and the short SHA; git tag
  `production` is moved; the GitHub Release named `production` is updated
  (changelog since the previous production tag, debug APK)
- `workflow_dispatch` with an optional extra tag → that tag and the short SHA

Images are `ghcr.io/<owner>/<repo>/{backend,web,runner}`. Authentication is
`GITHUB_TOKEN`. The web build uses `packages/api-client-ts` from the OpenAPI job
in the same workflow. There is no mobile image.

Run published images locally (does not rebuild):

```bash
docker network create surface-net
docker compose -f deploy/datastores/docker-compose.yml up -d
GHCR_TAG=dev docker compose \
  -f deploy/app/docker-compose.yml \
  -f deploy/app/docker-compose.ghcr.yml \
  up -d --no-build
```

`GET /health` reports `commit` and `version`. The web equivalent is `GET /api/health`.

## Google Cloud (`DEPLOY`)

`deploy/gcp/` applies only when GitHub variable `DEPLOY` is `true`. `false` destroys Cloud Run, Cloud SQL, Memorystore, the VPC connector, and the observability VM. State stays in `gs://light-scarab-516215-q1-tfstate`. A push to `main` calls Deploy after the image job; it does not wait for the rest of MAGIC ACTION.

`OBSERVABILITY=true` adds the Grafana VM, and only while `DEPLOY` is also `true`. The admin password is Secret Manager secret `surface-grafana-admin`.

```bash
gh workflow run deploy.yml -f image_tag=production
gh workflow run deploy.yml
```

The second command uses the variable as it is now. A failed post-deploy check rolls Cloud Run traffic back to the previous revisions. See `docs/evidence/SYS-RELEASE.md`.

## Local Kubernetes

```bash
IMAGE_TAG=production sh k8s/up.sh
sh k8s/break-redis.sh
```

Ingress: http://localhost:8090. API node port: http://localhost:8080/health. See `docs/evidence/SYS-K8S.md`.
