# SYS-SECRETS — Secrets management

## Feature

- Identifier: `SYS-SECRETS`
- Security claim: no secret is stored in the repository or its history, every
  configuration value is documented and bootable from `.env.example`, containers
  receive secrets from the environment only, and a running stack does not print a
  secret into its logs.

## Attack scenario

An evaluator starts from a fresh clone of the public repository and a shell with
Docker. The assets at risk are the JWT signing key, the internal service token,
the credential-encryption key, the Grafana admin password and the Postgres
password.

1. Read tracked files and every historical commit looking for a usable key or token.
2. Copy the example env file, boot all three Compose stacks, and read `docker compose logs`.
3. Inspect the image build definitions for a secret baked into an `ARG`, an `ENV`,
   or a file copied into the image.

Without the protection, step 1 recovers a live credential, step 2 prints one, or
step 3 reproduces it from an image layer. Any of those lets the evaluator mint
tokens, call the internal API, or decrypt stored connections.

## Reproduction

```bash
nix-shell -p gitleaks --run 'bash scripts/scan-secrets.sh'
# without nix, run the same two gitleaks commands from a container:
docker run --rm -v "$PWD":/repo -v /tmp/opencode/sec-secrets:/out -w /repo \
  zricethezav/gitleaks:latest detect --no-git --config .gitleaks.toml \
  --no-banner --redact --report-format json --report-path /out/gitleaks-tree.json
docker run --rm -v "$PWD":/repo -v /tmp/opencode/sec-secrets:/out -w /repo \
  --security-opt=label=disable zricethezav/gitleaks:latest detect \
  --config .gitleaks.toml --no-banner --redact --log-opts=--all \
  --report-format json --report-path /out/gitleaks-history.json
bash scripts/check-logs-for-secrets.sh
bash scripts/check-env-example.sh
```

A fresh clone additionally needs `pnpm --filter backend-nestjs exec prisma generate`
and `bash scripts/generate-api-client.sh` before Compose can build; README §1 now
documents that order.

The first command scans the working tree and all commits with `.gitleaks.toml`.
The second derives an env file from `.env.example`, replaces the secret values with
the marker `SYSSECRETS_DUMMY_7f3a9c`, boots the datastores, observability and app
stacks, waits for `GET /health` to return 200, checks that the marker is present in
each app container's environment, captures every container's logs, and greps them
for the marker. It tears the stacks down afterwards.

## Observed evidence

| Check | Result |
|---|---|
| `scan-secrets.sh`, working tree | `no leaks found` (837.15 MB scanned, 2026-12-07) |
| `scan-secrets.sh`, history | `no leaks found` (201 commits scanned, 2026-12-07) |
| Backend `GET /health` | `200` with the example env plus dummy secrets |
| Web `GET /` | `200` on the same fresh clone |
| Backend `GET /health` | `200` with the unmodified `.env.example` as the only env file |
| Marker in container environment | present in backend, web, runner and Grafana |
| `check-logs-for-secrets.sh`, logs | `0` matches in 564 lines across all three stacks (2026-12-07) |
| `check-env-example.sh` | `clean: every environment variable read by the source is documented in .env.example` |

Findings from the first scan and their disposition:

| Finding | Disposition |
|---|---|
| Private-key strings in Rust build artifacts under `target/` | gitignored compiler output; path allowlisted |
| Key-like string in built web output under `dist/` | gitignored build output; path allowlisted |
| Key in the local, gitignored `.env` | never committed; path allowlisted |
| NestJS README badge token in two READMEs | boilerplate placeholder; literal allowlisted |
| Two fixture API keys in the vendored Loco spike | synthetic `example.com` users with a hashed test password; pattern allowlisted |
| CI JWT placeholder in two deleted workflow files | self-describing test value; commits allowlisted |
| Two JWT secrets in the vendored Loco spike | replaced with explicit placeholders in the working tree; source commit recorded as revoked and allowlisted |

No value from a deployed environment was found. The two spike secrets were never
used by a running service: `docs/spikes/1/volume` is an unbuilt framework study with
no deployment or CI reference.

## Protection

- `.env.example` documents every variable the product reads from the environment
  with a one-line comment and a harmless local placeholder. The 2026-12-07 audit
  added `OIDC_REDIRECT_URI`, `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`, which
  the code reads but the root example omitted; a script comparing `process.env`
  references against the example now reports no gaps. `CONNECTION_KEY` is a valid
  32-byte all-zero base64 value so a fresh clone boots; its comment gives the
  command for a real key.
- `packages/backend-nestjs/.env.example` mirrors the API variables for a local,
  non-container run. `docs/agents/commands.md` lists the same variables by runtime.
- The root `.env` is gitignored. Compose loads it with `env_file`; the three
  Dockerfiles copy only source and lockfiles and declare no secret `ARG` or `ENV`.
  `PUBLIC_BACKEND_URL` is the only build argument and is a browser URL, not a secret.
  Package `.dockerignore` files exclude `.env`.
- `.gitleaks.toml` narrows its allowlist to exact commits, build-output paths, the
  local `.env` and two literal synthetic patterns. `scripts/scan-secrets.sh` runs it
  over the tree and the full history with `--redact` so the tool itself never prints
  a finding.
- `scripts/check-logs-for-secrets.sh` turns the "no secret in logs" claim into a
  repeatable check instead of a manual observation.

## Verification

Re-running both commands after the changes produced the table above. The log check
is distinguishable from a scenario that was never run: it asserts the marker is in
the container environment before it asserts the marker is absent from the logs, and
it waits for a 200 from the live backend. Injecting a deliberately leaked marker,
for example by adding `echo "$JWT_SECRET"` to the API entrypoint, makes the same
script fail.

The tree scan was re-run after the two spike secrets were replaced: both scans
report `no leaks found`.

## CI

| Check | Where it runs | Requirement |
|---|---|---|
| `Secret scan` in `.github/workflows/magic_action.yml` | every pull request, push to `dev`/`main`, and `workflow_dispatch` | `actions/checkout` with `fetch-depth: 0`, gitleaks `zricethezav/gitleaks:latest` via Docker; full history is needed for the commit allowlist. Fails on any finding and uploads `gitleaks-reports` |
| `check-logs-for-secrets.sh` | local / manual | Docker + Compose v2; builds the three images and needs the stack ports free |

The PR gate runs the same two `gitleaks detect` invocations as
`scripts/scan-secrets.sh` (working tree and `--log-opts=--all` history) with
`.gitleaks.toml` and `--redact`, so reports never contain literal secrets. The
log check stays out of the PR gate to avoid rebuilding three images on every push.

The log check creates `surface-net` if it is missing, so a fresh runner needs no
manual setup.

## Limits

- The 2026-12-07 log check ran in a fresh clone with renamed Compose projects and
  non-default host ports so it would not disturb the running development stacks.
  The images, env files and entrypoints were unchanged; only project names, host
  port mappings and one local collector port were overridden.
- Gitleaks is pattern-based. A secret in a new file type or with low entropy can be
  missed, and a new high-entropy non-secret can be reported. The allowlist entries
  are limited to the specific commits, paths and patterns listed above; adding a
  broad path allowlist would weaken future scans.
- A clean history scan means no credential was found in tracked content. It cannot
  prove that a credential never existed outside git.
- The log check exercises startup, migrations, health, the web SSR process and the
  runner loop. It does not exercise a full Gmail or Drive credential round trip, a
  provider error response, or a debug-level stack trace. Those paths are covered by
  connector tests and by the `SEC-CRYPTO` note.
- The placeholders in `.env.example` are local defaults (`postgres`, `change-me`,
  an all-zero key). They are safe to commit precisely because they are not usable
  in a deployed environment; the operator must replace them before exposing the
  stack.
