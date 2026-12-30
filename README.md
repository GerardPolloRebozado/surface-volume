# Surface Volume — Monorepo

[![MAGIC ACTION](https://github.com/GerardPolloRebozado/surface-volume/actions/workflows/magic_action.yml/badge.svg?branch=main)](https://github.com/GerardPolloRebozado/surface-volume/actions/workflows/magic_action.yml?query=branch%3Amain)

Automation platform: NestJS backend + Kotlin Multiplatform frontend, with a generated Kotlin API client from the NestJS OpenAPI spec.

```
surface-volume-monorepo/
├── packages/
│   ├── backend-nestjs/     # NestJS REST API (TypeScript)
│   ├── contract/           # API types + JSON fixtures, read by web and Kotlin
│   ├── web/                # Astro SSR web app (React islands + Tailwind)
│   ├── frontend-kmp/       # Kotlin Multiplatform (Android, desktop, iOS)
│   │   └── core/           # API DTOs and business rules shared by both UIs
│   ├── api-client-kt/      # Generated Kotlin client (gitignored)
│   └── api-client-ts/      # Generated TypeScript client (gitignored)
├── scripts/
│   └── generate-api-client.sh   # OpenAPI Generator → Kotlin client
├── docs/adr/               # Architecture Decision Records
├── decision/               # Stack recommendation
├── spikes/                 # Timeboxed technology spikes
└── .github/
    └── workflows/
        ├── magic_action.yml          # PR CI, OpenAPI clients, images to GHCR
        └── mirror.yml
```

---

## Stack

| Layer | Choice | ADR |
|---|---|---|
| Backend | NestJS (TypeScript, Node.js) | `docs/adr/0001-nestjs-backend.md` |
| Frontend | React for web; Kotlin Multiplatform + Compose for Android/desktop/iOS | `docs/adr/0002-kotlin-multiplatform-frontend.md` |
| Database | PostgreSQL (JSONB for workflow configs) | `docs/adr/0003-postgresql-database.md` |
| Contingency | MongoDB — deferred with explicit triggers | `docs/adr/0004-mongodb-workflow-json-future.md` |
| Hosting | Google Cloud | `docs/adr/0016-google-cloud.md` |
| Local runtime | Docker Compose (three projects) | `docs/adr/0018-compose-deployment.md` (supersedes `docs/adr/0005-azure-terraform.md`) |

**Stack decision:** `decision/RECOMMENDATION.md`

Full rationale: `docs/STACK-DECISION.md`

---

## Requirements to develop

### Backend (NestJS)

| Tool | Version | Install |
|---|---|---|
| Node.js | 20+ | https://nodejs.org/ |
| pnpm | 12+ | `npm install -g pnpm` or https://pnpm.io/install |
| NestJS CLI | 10.x | `pnpm add -g @nestjs/cli` |

Verify:
```bash
node --version        # v20.x
pnpm --version        # 12.x
nest --version        # 10.x
```

### Frontend (Kotlin Multiplatform)

| Tool | Version | Install |
|---|---|---|
| JDK | 17+ | https://adoptium.net/ |
| Android Studio | Latest | https://developer.android.com/studio |
| Gradle Wrapper | Included | `gradlew` / `gradlew.bat` |
| Docker | Any | https://www.docker.com/ (for API client generation) |

Environment variables:
```bash
export ANDROID_HOME="$HOME/Android/Sdk"      # Linux/macOS
export JAVA_HOME="/usr/lib/jvm/java-17-openjdk"  # adjust to your JDK path
export PATH="$ANDROID_HOME/tools:$ANDROID_HOME/platform-tools:$PATH"
```

Verify:
```bash
java -version        # 17.x
which android        # Android SDK tools
docker --version     # 20.x+
```

---

## Project setup

### 1. Clone and install

```bash
cd /path/to/surface-volume-monorepo
pnpm install
cp .env.example .env
```

Generated Prisma and API clients are gitignored. A fresh clone needs them before
the Compose images can build:

```bash
pnpm --filter backend-nestjs exec prisma generate
bash scripts/generate-api-client.sh
```

Then start the datastores, the app stack and observability:

```bash
docker compose -f deploy/datastores/docker-compose.yml up -d
docker compose -f deploy/app/docker-compose.yml up -d --build
docker compose -f deploy/observability/docker-compose.yml up -d

curl -fsS http://localhost:8080/health
curl -fsS http://localhost:4321/
```

The backend image runs `prisma migrate deploy` in its entrypoint, so no local
migration step is needed for the Compose stack. For a non-container API run, copy
`.env.example` into `packages/backend-nestjs/.env` and point `DATABASE_URL` at the
published port (`5433` for Compose, `5432` for devenv).

The datastores stack also starts Mailpit. Compose sends mail to `smtp://mailpit:1025`
when `SMTP_URL` is empty; open the catcher at http://localhost:8025. A host-run API
keeps logging mail until `SMTP_URL=smtp://localhost:1025` is set in
`packages/backend-nestjs/.env`. `MAIL_FROM` overrides the From header; unset keeps
`Accounts <accounts@example.com>`.

### 2. Backend (NestJS)

```bash
cd packages/backend-nestjs

# Development mode (watches for changes)
pnpm run start:dev

# Production build
pnpm run build

# Run tests
pnpm run test
```

The backend serves:
- REST API on `http://localhost:8080`
- Swagger UI on `http://localhost:8080/api`
- OpenAPI JSON on `http://localhost:8080/api-json` (written to `openapi.json` on startup)
- Service discovery on `http://localhost:8080/about.json`

### Service discovery

`GET /about.json` is a public, machine-readable catalogue of the built-in
services. It lists each service's id, name, auth fields, trigger and action ids
with their names, and the input/output field schemas for every trigger and
action. Clients use these ids and fields instead of hard-coding the catalogue.

```bash
curl -s http://localhost:8080/about.json | jq '{schema_version, services: [.services[].id]}'
```

The payload is `{"schema_version", "generated_at", "services"}`, where
`services` is `AppCatalogueDto[]` — the same shape returned by `GET /apps`, so
adding a node changes the data but not the payload shape. The shape is described
by [`docs/api/catalogue.v1.schema.json`](docs/api/catalogue.v1.schema.json).

| Endpoint | Auth | Contents |
|---|---|---|
| `GET /about.json` | public | Built-in services only |
| `GET /apps` | bearer token | Built-in services plus the caller's custom connectors |

A schema change bumps `CATALOGUE_SCHEMA_VERSION` in
`packages/backend-nestjs/src/apps/apps.dto.ts`, the `const` in the JSON schema and
the ADR under `docs/adr/`. Adding a service, action or trigger needs none of
these: follow [`HOWTOCONTRIBUTE.md`](HOWTOCONTRIBUTE.md) and the change appears
in both endpoints automatically.

### 3. Frontend

Web (React):

```bash
# From the repo root
pnpm dev:web      # dev server
pnpm build:web    # type-check + bundle
```

Mobile/desktop (Kotlin Multiplatform):

```bash
cd packages/frontend-kmp

# Run shared module tests (JVM only, no device needed)
./gradlew :shared:test

# Decode the API fixtures into the shared DTOs
./gradlew :core:jvmTest

# Install on Android emulator/device
./gradlew :androidApp:installDebug
```

The server address is set inside the app, not only at build time: on the sign-in
screen tap **Change** next to "Server: …" (or **Settings → Server address** once
signed in). It is saved on the device and survives restarts. Use
`http://10.0.2.2:8080` from the Android emulator, or `http://<LAN IP of the
machine running the API>:8080` from a phone on the same network. The build-time
`SURFACE_VOLUME_API_BASE_URL` only sets the default.

Both UIs read the same API shape from `packages/contract` (types derived from the
backend's graph) and the same demo JSON from `packages/contract/fixtures`.

---

## Android app (APK)

The app stack builds an installable debug APK in a one-shot `mobile` container and
the web serves it. Run from the repo root after the setup in §1:

```bash
# Whole stack, including the APK build
docker compose -f deploy/app/docker-compose.yml up -d --build

# APK only (rebuild after changing the app)
docker compose -f deploy/app/docker-compose.yml run --rm --build mobile

# Without Docker (JDK 17 + Android SDK)
cd packages/frontend-kmp && ./gradlew :androidApp:assembleDebug
```

| What | Where |
|---|---|
| API | http://localhost:8080 (health: http://localhost:8080/health) |
| Web | http://localhost:4321 |
| APK download | http://localhost:4321/client.apk (also linked from http://localhost:4321/android) |
| APK on the host (Compose) | `dist/android/client.apk` |
| APK on the host (Gradle) | `packages/frontend-kmp/androidApp/build/outputs/apk/debug/androidApp-debug.apk` |

The `mobile` image is built for `linux/amd64` because the Android build tools
(`aapt2`) ship for x86_64 Linux only; on Apple Silicon Docker runs it under
emulation. The container copies the APK and exits, so `docker compose ps` shows it as
exited (code 0). Until the APK exists, `/client.apk` returns `404`.

Measured on an Apple Silicon Mac (Docker with 8 CPUs, 3.8 GiB RAM): about 4.5 minutes
with a warm Gradle cache. The first build also downloads Gradle, the dependencies and
the Android SDK packages, so expect roughly twice that. The Gradle cache is a BuildKit
cache mount, so later builds reuse it. The image caps Gradle at 2.5 GiB and two
workers (`GRADLE_JVMARGS`, `GRADLE_MAX_WORKERS` build args), so Docker needs about
4 GB of memory. With less, the build stops with `cannot allocate memory`.

Install and point the app at your server:

```bash
adb install -r dist/android/client.apk
```

On Android 17 and later the app asks at startup to connect to nearby devices
(`ACCESS_LOCAL_NETWORK`). Allow it: without it Android blocks connections to
addresses on the device's own network, including `10.0.2.2` on the emulator and your
computer's LAN address on a phone. If you denied it, enable it in the app's
Android settings (Permissions → Nearby devices).

On first launch, tap **Change** next to "Server: …" on the sign-in screen (later:
**Settings → Server address**). The address is saved on the device.

Each machine signs debug builds with its own key, so an APK built by Compose cannot
replace one built by Gradle on your machine (or the other way round). Uninstall
first: `adb uninstall org.surfacevolume.surface`.

| Device | Server address |
|---|---|
| Android emulator | `http://10.0.2.2:8080` (the default baked into the APK) |
| Phone on the same network | `http://<LAN IP of the machine running Compose>:8080` |

To bake a different default address into the APK, set it for the build command
(users can still change it in the app). The root `.env` is not read for build
arguments when the compose file lives in `deploy/app/`:

```bash
SURFACE_VOLUME_API_BASE_URL=http://192.168.1.10:8080 \
  docker compose -f deploy/app/docker-compose.yml run --rm --build mobile
```

---

## API contract for the current mocks

Until the endpoints exist, `packages/contract` is the API. `types.ts` derives the
workflow graph from `packages/backend-nestjs/src/workflow/workflow.types.ts`, and
`fixtures/*.json` is read by **both** clients: the React app imports it directly,
`:core` decodes it into `@Serializable` DTOs with `ignoreUnknownKeys = false`.
That decode runs in `:core:jvmTest`, so a fixture and a DTO cannot drift apart
without failing the build.

---

## Authentication: local accounts and OIDC

Local sign-up, email confirmation and username/password sign-in stay the default.
With Mailpit, the confirmation link is in the catcher UI at http://localhost:8025.
Without `SMTP_URL` on a host-run API, the same link is printed in the API log.
OIDC is an additional login method for an external identity provider; it is
disabled until an issuer and client id are configured. Delegated OAuth 2.0 for
service connections is a separate flow with its own encrypted credential
lifecycle ([persistence model](docs/persistence.md#2-connections-what-the-app-may-do-on-the-users-behalf)).

Configure the provider in `packages/backend-nestjs/.env` (or the Compose root `.env`):

```dotenv
WEB_URL=http://localhost:4321
OIDC_PROVIDER_ID=epitech
OIDC_PROVIDER_NAME=Epitech
OIDC_ISSUER=https://idp.example.com
OIDC_CLIENT_ID=<client id>
OIDC_CLIENT_SECRET=<client secret>
OIDC_SCOPES=openid profile email
OIDC_ALLOWED_REDIRECT_URIS=http://localhost:8080/auth/oidc/callback,surfacevolume://auth/callback
```

`OIDC_REDIRECT_URI` defaults to `${APP_URL}/auth/oidc/callback` and is always
allow-listed. Every other callback must appear in `OIDC_ALLOWED_REDIRECT_URIS`
exactly; the Android app uses `surfacevolume://auth/callback`. The provider must
publish a discovery document and return a verified email address.

Web flow: the sign-in page loads `GET /auth/oidc/providers`, calls
`GET /auth/oidc/authorize` through the web proxy and opens the returned URL.
The provider redirects to `GET /auth/oidc/callback`, which validates the
single-use state and ID token, sets the same HttpOnly cookies as a local sign-in
and redirects to `${WEB_URL}/workflows`. Android opens the same authorize URL
and exchanges the code with `POST /auth/oidc/callback`, receiving the token pair
in the body.

An external identity is linked by its `(provider, sub)` pair, never by email. If
the email already belongs to a local account, the callback returns a short-lived
`LINK_REQUIRED` token; the user signs in locally and calls `POST /auth/oidc/link`
before the link is created. A new verified email creates a passwordless account.
`GET/DELETE /auth/oidc/identities` list and unlink identities; the last identity
cannot be unlinked without a password. See
[ADR 0017](docs/adr/0017-oidc-login.md) for the threat model, alternatives and
limits.

---

## Type sharing: OpenAPI -> API clients

The frontends call the backend through generated API clients, so the API contract is type-safe and changes in the backend are caught at compile time.

### How it works

NestJS DTOs (@nestjs/swagger decorators)
        |
        v openapi.json  (written by src/main.ts on startup)
                  |
                  v scripts/generate-api-client.sh
                            |
                            +-> packages/api-client-kt/   (generated Kotlin Multiplatform client, uses Ktor)
                            |                               |
                            |                               v
                            |                          frontend-kmp/shared/   (imports generated client)
                            |
                            +-> packages/api-client-ts/   (generated TypeScript/Axios client)
                                        |
                                        v
                                  packages/web/   (imports via @api-client alias)

### Generate both clients locally

```bash
# From repo root
bash scripts/generate-api-client.sh
```

Requires Docker (uses `openapitools/openapi-generator-cli`).

The script:
1. Ensures the OpenAPI spec exists (builds/starts NestJS if needed)
2. Generates the Kotlin Multiplatform client (library=multiplatform, Ktor-based) -> packages/api-client-kt/
3. Generates the TypeScript/Axios client -> packages/api-client-ts/

### OpenAPI contract checks

The served OpenAPI document is the contract for web/mobile clients. CI fails if
an MVP route is missing or the served document cannot be generated.

```bash
# Check MVP routes against the served OpenAPI document
pnpm --filter backend-nestjs run test:openapi

# Regenerate TypeScript and Kotlin clients from the served spec
pnpm generate:api-client
```

When a client starts calling a new endpoint, add it to `MVP_ROUTES` in
`packages/backend-nestjs/test/openapi.e2e-spec.ts`.

### Kotlin client usage (KMP)

```kotlin
import surfacevolume.api.client.AuthApi
import surfacevolume.api.models.SignInDto

val api = AuthApi(baseUrl = "http://localhost:8080")
val response = api.authControllerSignIn(SignInDto("user@example.com", "password"))
if (response.success) {
    val tokens = response.body()
    // tokens.accessToken, tokens.refreshToken
}
```

The generated client is copied into packages/frontend-kmp/shared/src/commonMain/kotlin/ so it's available on all KMP targets (JVM, Android, iOS, JS, Wasm).

### TypeScript client usage (Astro)

```ts
import { authApi } from '@/lib/api-client'

const response = await authApi.authControllerSignIn({
  email: 'user@example.com',
  password: 'password',
})
```

The generated client is not meant to be hand-edited — it is always regenerated from the OpenAPI spec.

---

## Observability

All telemetry is self-hosted OpenTelemetry, visualised in Grafana. The deployment
is split into three Compose projects so the monitoring backends are deployed once,
not alongside every app instance. See `docs/adr/0012-observability.md` for the
decision and rejected alternatives.

Start everything (from the repo root). The generated API clients are gitignored,
so generate them once before building the web image:

```bash
pnpm generate:api-client             # requires Docker
cp .env.example .env                 # then edit the secrets
docker network create surface-net    # once per host
docker compose -f deploy/datastores/docker-compose.yml up -d
docker compose -f deploy/observability/docker-compose.yml up -d
docker compose -f deploy/app/docker-compose.yml up -d --scale runner=3
```

| Endpoint | URL |
|---|---|
| Grafana | http://localhost:3001 (admin / value of `GF_SECURITY_ADMIN_PASSWORD`) |
| Prometheus | http://localhost:9090 |
| Tempo | http://localhost:3200 |
| Loki | http://localhost:3100 |
| OTel Collector | `otel-collector:4318` on `surface-net` |
| Web app (Astro SSR) | http://localhost:4321 |
| Backend health | http://localhost:8080/health and /health/ready |
| Mailpit | http://localhost:8025 (SMTP on localhost:1025) |

Three dashboards are provisioned automatically under the **Surface Volume**
folder: *Service overview*, *Queue and workflows*, and *Runner fleet*. Alert
rules are provisioned into Grafana Alerting (in-app only; no notification channel
is configured).

Telemetry is kept for 30 days. Prometheus stores compressed TSDB blocks with
`--storage.tsdb.retention.time=30d`; Loki compacts chunks every 10 minutes and
deletes data older than 30 days with a 2-hour delete delay; Tempo's backend
worker drops blocks older than 30 days. Grafana's own database holds dashboards
and alert rules, not telemetry.

The backend preloads the OTel SDK via `NODE_OPTIONS --require
./dist/telemetry/instrumentation.js` (see `packages/backend-nestjs/entrypoint.sh`).
The Astro SSR web server does the same with `--require ./telemetry.cjs`, and its
auth proxy calls carry spans (`Web.signIn`, `Web.getMe`, …) that join the same
trace as the backend. Traces, metrics and logs are exported over OTLP/HTTP using
the standard `OTEL_*` variables in `deploy/app/docker-compose.yml`. The runner
does the same through `packages/runner-rs/src/telemetry.rs`. A trace that starts
when a workflow step is enqueued continues in the Rust runner via
`trace.traceparent` in the job payload and in the `traceparent` header of
internal API calls.

Sensitive headers and JSON keys (`token`, `secret`, `password`, API keys,
credentials, …) are masked as `[REDACTED]` in both services before being exported.

### Running the services in dev mode (no app containers)

Postgres and Redis can stay in `deploy/datastores` (or come from devenv on their
default ports). Run the app processes on the host with env overrides:

```bash
# Backend
cd packages/backend-nestjs
DATABASE_URL='postgresql://postgres:postgres@localhost:5433/surface_volume?schema=public' \
REDIS_HOST=localhost REDIS_PORT=6380 \
INTERNAL_SERVICE_TOKEN=change-me \
CONNECTION_KEY="$(openssl rand -base64 32)" \
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 \
NODE_OPTIONS='-r ts-node/register -r ./src/telemetry/instrumentation.ts' \
pnpm run start:dev

# Web (separate terminal)
cd packages/web
PUBLIC_BACKEND_URL=http://localhost:8080 pnpm run dev

# Runner (separate terminal)
cd packages/runner-rs
REDIS_URL=redis://localhost:6380 API_BASE_URL=http://localhost:8080 \
INTERNAL_SERVICE_TOKEN=change-me \
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 \
cargo run -- work
```

The observability stack can keep running in Docker; the host processes reach the
collector at `localhost:4318`. `CONNECTION_KEY` must be the same random 32-byte
base64 value for both dev and Compose, otherwise saved connections cannot be
decrypted.

---

## Release images

**MAGIC ACTION** generates the API clients, then builds `backend`, `web`, and `runner`. A pull request only builds. A push to `dev` or `main`, or **Run workflow**, publishes to GitHub Container Registry. `dev` is the pre-production channel. `main` is production. There is no version-number tag.

| Event | Docker tags | Git tag |
|---|---|---|
| Push to `dev` | `dev`, short SHA | `dev` (moved) |
| Push to `main` | `production`, `latest`, short SHA | `production` (moved), plus a GitHub Release named `production` (changelog and debug APK) |
| Manual run | the extra tag you type (optional), short SHA | none |

`GET /health` and the web `GET /api/health` return `commit` (short SHA) and `version` from the image. The runner logs the same pair.

Images:

```text
ghcr.io/gerardpollorebozado/surface-volume/backend
ghcr.io/gerardpollorebozado/surface-volume/web
ghcr.io/gerardpollorebozado/surface-volume/runner
```

```bash
docker network create surface-net
docker compose -f deploy/datastores/docker-compose.yml up -d
GHCR_TAG=dev docker compose \
  -f deploy/app/docker-compose.yml \
  -f deploy/app/docker-compose.ghcr.yml \
  up -d --no-build
```

Open http://localhost:4321 (web) and http://localhost:8080/health (API). Images are currently linux/amd64; Docker Desktop on Apple Silicon runs them through emulation.

Private packages need `docker login ghcr.io` with a GitHub token that can read packages. No GCP secret is required to publish.

### Hosted stack (on only while `DEPLOY=true`)

`deploy/gcp/` is Terraform for Cloud Run, Cloud SQL, Memorystore, and a VPC connector in `europe-west1`. It pulls GHCR tags. It does not build images.

One-time, outside the destroy switch: a service account key in GitHub secret `GCP_SA_KEY`, and GitHub secrets `JWT_SECRET`, `INTERNAL_SERVICE_TOKEN`, `CONNECTION_KEY`. The workflow creates the state bucket `gs://light-scarab-516215-q1-tfstate` and does not delete it.

Set the Actions variable `DEPLOY` to `true` or `false`. A push to `main` applies that value after the images are on GHCR. To run it by hand:

```bash
gh workflow run deploy.yml --repo GerardPolloRebozado/surface-volume -f image_tag=production
gh workflow run deploy.yml --repo GerardPolloRebozado/surface-volume
```

`false` destroys the paid resources. A failed health check after `true` sends Cloud Run traffic back to the previous revisions.

Grafana on Google Cloud uses a second Actions variable, `OBSERVABILITY`. The VM is created only when `OBSERVABILITY` and `DEPLOY` are both `true`. The workflow prints the Grafana URL. The admin user is `admin` and the password is Secret Manager secret `surface-grafana-admin`. Local Grafana is unchanged: `docker compose -f deploy/observability/docker-compose.yml up -d` on port 3001.

Details: `docs/evidence/SYS-RELEASE.md`.

### Local Kubernetes

```bash
sh k8s/up.sh
```

Web through Ingress: http://localhost:8090. API: http://localhost:8080/health. The API has one replica. The runner has two: delete one runner pod and the other keeps consuming jobs. `sh k8s/break-redis.sh` is the broken component. Details: `docs/evidence/SYS-K8S.md`.

---

## Commands reference

| Command | Where | What it does |
|---|---|---|
| `pnpm install` | root | Install all workspace dependencies |
| `pnpm run start:dev` | `packages/backend-nestjs` | Start NestJS in watch mode |
| `pnpm run build` | `packages/backend-nestjs` | Build NestJS for production |
| `./gradlew :shared:test` | `packages/frontend-kmp` | Run shared module tests |
| `./gradlew :core:jvmTest` | `packages/frontend-kmp` | Decode the contract fixtures into the Kotlin DTOs |
| `./gradlew :androidApp:installDebug` | `packages/frontend-kmp` | Install Android app on device |
| `pnpm dev:web` | root | Start the React dev server |
| `pnpm build:web` | root | Type-check and bundle the React app |
| `bash scripts/generate-api-client.sh` | root | Generate Kotlin + TypeScript clients from OpenAPI |
| `docker compose -f deploy/datastores/docker-compose.yml up -d` | root | Start Postgres, Redis, Mailpit and the hourly backup sidecar |
| `bash scripts/backup.sh` | root | Write an on-demand timestamped Postgres dump under `backups/` |
| `bash scripts/restore.sh backups/<file>.dump` | root | Restore a dump; stops the app stack, restores, starts it again |
| `docker compose -f deploy/observability/docker-compose.yml up -d` | root | Start Collector, Tempo, Prometheus, Loki and Grafana |
| `docker compose -f deploy/app/docker-compose.yml up -d --scale runner=3` | root | Start the web app, backend and three runners |
| `docker compose -f deploy/app/docker-compose.yml run --rm --build mobile` | root | Build the Android APK into `dist/android/client.apk` (served at http://localhost:4321/client.apk) |

---

## Documentation

Full index: [`docs/README.md`](docs/README.md).
Every Markdown document is built into a searchable documentation site with
grouped navigation, light/dark themes and links back to the source:

```bash
pnpm docs:site:preview   # builds into docs-site/ and serves on http://localhost:8088
```

The site is published to GitHub Pages from `main` by
`.github/workflows/docs-site.yml` (enable Pages with "GitHub Actions" as the
source in repository settings). Pull requests build it but do not publish.

Source documents:

- [`HOWTOCONTRIBUTE.md`](HOWTOCONTRIBUTE.md) — Add a connector, action, trigger or control node
- [`docs/adr/`](docs/adr/) — Architecture Decision Records
- [`docs/evidence/`](docs/evidence/) — Acceptance evidence for additional features
- [`docs/FEATURE-STATUS.md`](docs/FEATURE-STATUS.md) — What is actually implemented, with source links and known gaps
- [`docs/decision/RECOMMENDATION.md`](docs/decision/RECOMMENDATION.md) — Stack selection rationale
- [`docs/STACK-DECISION.md`](docs/STACK-DECISION.md) — Full stack decision document
- [`docs/spikes/`](docs/spikes/) — Technology spikes and comparisons
- [`packages/frontend-kmp/README.md`](packages/frontend-kmp/README.md) — KMP-specific setup guide
