# SEC-CRYPTO — Encryption at rest

Evidence note following `docs/area-security_evidence.pdf`. Every claim below is
checked by one command, `bash scripts/verify-crypto.sh`, which an evaluator can run
live.

## Feature

- Identifier: `SEC-CRYPTO`.
- Claim: third-party tokens are stored only as AES-256-GCM ciphertext. A database
  dump, the logs of a full AREA run and the queue payloads contain no token. The
  key lives outside the repository and the database, it can be rotated without
  losing data, and a ciphertext altered by one byte is detected and refused.

## Attack scenario

- **Attacker and starting point.** Someone with read access to a database dump or
  backup, a replica, or the database itself, for example through a leaked backup
  bucket or a compromised read-only role. They do not have the application's
  environment. A second attacker has **write** access to the database and alters
  a stored credential.
- **Asset at risk.** Each user's delegated access to third-party accounts: the
  Mastodon access token and instance URL, Google, Spotify and Notion OAuth access
  and refresh tokens, Discord bot tokens, and webhook signing secrets.
- **Action.** `pg_dump` the database and search it for tokens. For the second
  attacker: flip one byte of `connections.credentials_enc` and wait for the next
  run.
- **Impact without the protection.** The dump yields working bearer tokens for
  every connected account. The attacker can post, read mail and act as every user
  on every provider until each user revokes access by hand. A silently altered
  blob could make the platform send a corrupted or substituted token.

### What a dump exposes

Columns in a full dump, and what each would give an attacker:

| Data | Column | Stored as | Sensitive? |
|---|---|---|---|
| Third-party access and refresh tokens, API keys, instance URLs | `connections.credentials_enc` | AES-256-GCM | **Yes: direct account takeover** |
| Webhook signing secrets | `workflow_triggers.webhook_secret_enc` | AES-256-GCM | Yes: lets someone forge provider events |
| OIDC PKCE verifiers (10-minute lifetime) | `oauth_states.code_verifier_enc` | AES-256-GCM | Yes, short-lived |
| TOTP seeds | `mfa_factors.secret_enc` | AES-256-GCM | Yes: second factor |
| Passwords | `users.password_hash` | scrypt hash (`PasswordHasher`, PHC format) | Offline cracking only |
| Recovery and email tokens | `*_hash`, `authentication_email_tokens.fingerprint` | Hash | No usable secret |
| Refresh-token ids | `authentication_refresh_tokens.id` | Random id; the JWT is not stored | No; signing needs `JWT_SECRET` |
| OIDC client secret (admin-configured) | `oidc_providers.client_secret_enc` | AES-256-GCM | Yes: impersonates the app at the provider |
| Push device tokens | `push_devices.token` | **Plain text** | Low: lets someone send notifications to the device |
| E-mails, names, workflow definitions, trigger payloads, step outputs | various | Plain text | Personal data, not credentials; covered by `SEC-GDPR`, not by this feature |

The credential columns have been encrypted since the first migration
(`20261116000000_init`), so no historical plaintext dump of the product exists.
To show what one would expose, the script stores the same credential twice: once
the way the API does, and once as plain JSON in a separate baseline schema,
`seccrypto_baseline.connections`. It then dumps both.

## Reproduction

```bash
bash scripts/verify-crypto.sh                 # about 2 min after the first build
LOG_DIR=/tmp/evidence bash scripts/verify-crypto.sh  # choose the artifact folder
```

Requirements: Docker, pnpm (after `pnpm install`), cargo, `openssl`, and outbound
HTTPS to `mastodon.social`, or set `SECCRYPTO_INSTANCE` to another Mastodon
instance. Ports `55433`, `56380` and `18080` must be free; override them with
`SECCRYPTO_PG_PORT`, `SECCRYPTO_REDIS_PORT` and `SECCRYPTO_API_PORT`. The script
does not touch the development database or stacks.

What it does:

1. Starts a throwaway Postgres 16 and Redis 7, runs `prisma migrate deploy`, and
   builds the API and the runner.
2. Starts the API (`dist/main.js` with the OpenTelemetry preload, spans exported
   to the log) and the runner (`RUST_LOG=debug`). Both get random keys and an
   environment built with `env -i`, so no developer `.env` leaks in.
3. Creates a user and a Mastodon connection whose access token is a random marker,
   `SECCRYPTO_PROBE_<16 hex>`. It encrypts it with the same
   `ConnectionCryptoService` that `POST /connections` uses. The marker is not a
   real credential.
4. Signs in through `POST /auth/sign-in`, saves a workflow (timer trigger →
   Mastodon `post_status`), starts it with `POST /workflows/:id/run`, and waits.
   The API decrypts the token and builds a plan. The runner sends it to the
   provider, which answers `401`. This is a complete trigger → action run.
5. Dumps the baseline table and the whole product schema. It searches both dumps
   for the marker as text, hex (how `bytea` is dumped) and base64.
6. Searches the API log, the runner log and every Redis key and BullMQ job for the
   marker in the same three encodings.
7. Rotates from key v1 to key v2 and checks which keys can read the row.
8. Flips one bit of byte 40 of `credentials_enc` in SQL, runs the workflow again
   and calls `POST /connections/:id/test`.

The script exits `1` if any check fails. Artifacts (dumps, logs, Redis contents,
API responses) are written to `$LOG_DIR/sec-crypto/`, by default
`/tmp/opencode/sec-crypto`.

Unit tests for the same properties, with no stack needed:

```bash
cd packages/backend-nestjs
pnpm exec jest src/connections src/internal/step-runner.service.spec.ts
```

### Doing it by hand during a defense

With the normal stack running and a connection created in the UI:

```bash
docker exec -it surface-datastores-postgres-1 psql -U postgres -d surface_volume
```

```sql
-- the evaluator reads ciphertext
select id, app_id, key_version, encode(credentials_enc, 'hex') from connections;
-- the evaluator alters one byte
update connections
   set credentials_enc = set_byte(credentials_enc, 40, get_byte(credentials_enc, 40) # 1)
 where id = '<connection id>';
```

Next, press **Test** on the connection in Services, or run any workflow that uses
it. The test returns `ok: false` with "Stored credentials failed the integrity
check; verify the configured keys before reconnecting the account". A run fails
the step as `fatal`, without building a plan for the runner. The connection stays
`active` and its triggers stay enabled: a local key or integrity failure is not a
dead provider credential (invariant 8). To recover, restore the correct key, undo
the byte change (or restore a clean backup) and retry. Only reconnect the account
if the key is confirmed correct and the blob is genuinely unusable.

## Observed evidence

`bash scripts/verify-crypto.sh` on 2026-12-14 (Linux, Docker 29.10, Postgres 16,
`mastodon.social` as the provider). Abridged output; each `PASS` line is an
assertion the script makes:

```
=== 2. a full AREA run uses it: API plans, runner calls https://mastodon.social, provider answers 401 ===
run 01a274f6-d9ec-76ff-8e98-b04825ea3983 status failed
  step trigger succeeded
  step post failed auth_expired status returned 401 Unauthorized
PASS  run 1 reached the provider and was rejected as auth_expired (1)

=== 3. baseline: what a dump exposes when the same credential is stored in clear ===
01a274f6-...-586feff4e211  mastodon  {"accessToken": "SECCRYPTO_PROBE_8f283a032d508e70", "instanceUrl": "https://mastodon.social"}
PASS  marker visible in the unencrypted baseline dump (yes)

=== 4. protected: full data dump of the product schema after the run ===
01a274f6-...-586feff4e211|mastodon|1|118|832c19104662b0100dadc251|5e2587d3d69483df43cb3c753e60c9f6|a6a309889590578aca6bc2afc7e5f5d602f8550dff579f90...
PASS  marker (text, hex or base64) in the full product dump (0)

=== 5. no token in logs or queue payloads ===
PASS  API log is non-empty and traced the run (yes)
PASS  runner log is non-empty and processed a job (yes)
PASS  marker in API log (0)
PASS  marker in runner log (RUST_LOG=debug) (0)
PASS  marker in Redis keys and job payloads (0)

=== 6. key rotation: v1 -> v2 ===
connections.credentials_enc: already current 0, to re-encrypt 1, written 1, changed concurrently 0, unreadable 0
PASS  connection row now on key version 2 (2)
key_version 2, decrypts with the configured keyring: token matches the marker
PASS  v2 key alone decrypts the rotated row (1)
refused: No decryption key is configured for key version 2
PASS  retired v1 key no longer opens the row (1)

=== 7. tamper: flip one bit of one ciphertext byte in the database ===
byte 40 before: 213
byte 40 after:  212
run 01a274f6-f05f-75da-ab81-312f0942d5fd status failed
  step trigger succeeded
  step post failed fatal Stored credentials failed the integrity check; verify the configured keys before reconnecting the account
PASS  run 2 step refused by the API before a plan is built (1)
PASS  runner made no provider call for run 2 (6)
connection status active: null
PASS  connection stays active after tamper (1)
POST /connections/:id/test -> 200 {"ok":false,"account":"seccrypto-probe display name","message":"Stored credentials failed the integrity check; verify the configured keys before reconnecting the account"}
PASS  connection test refuses the tampered credential (1)

=== 8. logs again, after rotation and tamper ===
PASS  marker in API log (0)
PASS  marker in runner log (0)

SEC-CRYPTO: all checks passed.
```

Re-run on 2026-12-30 with a row-binding section added (now section 8; the logs
section is 9): all checks passed again. Section 8 stores a second bound
connection, copies the first row's `credentials_enc` onto it in Postgres, and
decryption under the second row's identity is refused with the integrity-check
error; after the original ciphertext is restored it decrypts again. The same
re-run fixed a pre-existing section 7 query bug: the script nulls `last_error`
and then concatenated it into the status string, which made the whole string
NULL and the check fail.

The ciphertext row shows the stored layout: a 12-byte IV, a 16-byte GCM tag, then
the ciphertext. The 118-byte blob for a 90-byte JSON object is 28 bytes of IV and
tag plus ciphertext of the same length as the plaintext.

Unit tests (`jest src/connections src/internal src/triggers`, 2026-12-19): 4 suites,
17 tests passed. They include:

- `connection-crypto.service.spec.ts`: the ciphertext does not contain the token;
  a flipped byte in the IV, the tag or the ciphertext is refused, and the error
  does not echo the token; a v1 blob still decrypts after rotation to v2 while
  v1 is listed in `CONNECTION_KEYS_PREVIOUS`; a missing v1 key raises the distinct
  `CredentialKeyringError`; key parsing errors; connection ciphertexts bound to
  one row identity are refused under another, while legacy unbound rows still
  decrypt until the binding backfill runs.
- `planRotation`: old rows are re-encrypted, rows already current are skipped, and
  a tampered row is reported, not rewritten.
- `connections.service.spec.ts`: `test()` on a tampered blob or a missing key
  returns `ok: false` and does **not** disable the connection.
- `step-runner.service.spec.ts`: a claim whose credential cannot be decrypted
  fails the step as `fatal`, does not call the executor and does not reject the
  connection.
- `triggers.service.spec.ts`: a poll whose credential cannot be decrypted backs
  off and is re-enqueued; the trigger stays enabled.

## Protection

| Mechanism | Where |
|---|---|
| AES-256-GCM, 96-bit random IV per encryption, 128-bit tag; blob = `iv ‖ tag ‖ ciphertext` | `packages/backend-nestjs/src/connections/connection-cipher.ts` |
| Keyring: current key + version, retired keys for decrypt only; the row's `key_version` selects the key | `src/connections/connection-crypto.service.ts` (`loadKeyring`, `decrypt(blob, keyVersion)`) |
| A failed tag check raises `CredentialDecryptError`; a missing key or bad key config raises `CredentialKeyringError`. Both have fixed messages that never contain the value, and neither is a provider auth failure | same file |
| Run path: the step fails as `fatal`, the connection stays `active`; no plan is built, so the runner never sees the blob | `src/internal/step-runner.service.ts` (`claimInner`) |
| Poll path: the trigger backs off with `lastError` and is re-enqueued; it stays enabled and recovers when the key is restored | `src/triggers/triggers.service.ts` (`triggerContext`, `fail`) |
| Connection test: `ok: false` with an operator-actionable message, connection stays `active` | `src/connections/connections.service.ts` (`test`) |
| Webhook secret that fails to decrypt: `401` | `src/hooks/hooks.service.ts` (`webhookSecret`) |
| Re-encryption job for key rotation | `scripts/rotate-connection-key.ts`, `src/connections/key-rotation.ts` |
| Row-binding backfill for legacy connection rows | `scripts/bind-connection-aad.ts` (`pnpm connections:bind-aad`) |
| Credentials leave the API only inside a plan sent to the runner over the internal API, in request headers; they are never in Redis, `RunStep.inputs`, URLs or logs | `docs/agents/credentials.md`, runner `redaction.rs` |

### Key provisioning

- `CONNECTION_KEY` holds 32 random bytes, base64-encoded:
  `openssl rand -base64 32`. Any other length stops the service at first use.
- It is read only from the process environment: Compose `env_file: .env` or the
  deployment's secret store. It is not in the repository (`.env` is gitignored and
  `.gitleaks.toml` scans history; see `docs/evidence/SYS-SECRETS.md`), not in the
  images (the Dockerfiles declare no secret `ARG` or `ENV`), and not in the
  database (only `key_version`, an integer, is stored).
- `.env.example` ships an all-zero key so a fresh clone boots. It is public, and it
  must be replaced before any real credential is stored.
- Only the API needs the key. The runner, the web app and the mobile app never
  get it.
- Back the key up separately from database backups. A database backup without
  the key cannot be read, and that is intended. Losing every copy of the key
  means every user must reconnect.

### Key rotation

Rotation is needed after a suspected key leak, when an operator with access
leaves, or on a schedule.

1. Generate the new key: `openssl rand -base64 32`.
2. Deploy the API with the new key as current and the old key as retired:

   ```dotenv
   CONNECTION_KEY=<new key>
   CONNECTION_KEY_VERSION=2
   CONNECTION_KEYS_PREVIOUS=1:<old key>
   ```

   From then on, every new or refreshed credential is written with v2. Rows still
   on v1 are decrypted with the old key, so nothing breaks while both versions
   exist.
3. Re-encrypt existing rows:

   ```bash
   ROTATE_DRY_RUN=1 pnpm --filter backend-nestjs run rotate:key   # counts only
   pnpm --filter backend-nestjs run rotate:key
   ```

   The script decrypts every `*_enc` column (`connections`, `workflow_triggers`,
   `oauth_states`, `mfa_factors`) with the key its `key_version` names. It
   re-encrypts with the current key and updates each row only if its
   `key_version` is still the old value. A row the API changed in the meantime
   (for example, an OAuth refresh) is already on v2 and is skipped. The script
   prints counts and row ids, never values. It exits `1` if any row is
   unreadable.
4. When a dry run reports `to re-encrypt 0` for every column, remove the entry
   from `CONNECTION_KEYS_PREVIOUS` and restart the API. The old key now opens
   nothing in the database. Destroy it.

**Data still encrypted with a previous key.** It stays readable as long as that
version is listed in `CONNECTION_KEYS_PREVIOUS`. If a version is removed too
early, every row still on it fails with "No decryption key is configured for key
version N; restore it in CONNECTION_KEYS_PREVIOUS". Runs fail as `fatal` and polls
back off, but no connection is disabled and no user has to reconnect. To recover,
add the version back (or roll back `CONNECTION_KEY`/`CONNECTION_KEY_VERSION`),
restart the API and re-run the rotation script. Backups taken before the rotation
still need the old key. Keep it, sealed, for the backup retention period, or
accept that those backups can no longer be read.

### Non-destructive recovery path

A local key problem is an operator incident, not a dead user credential. The
distinction is deliberate so that one bad deployment cannot mass-disable healthy
connections (invariant 8):

| Symptom | Error | Effect | Recovery |
|---|---|---|---|
| Key version not in the keyring, missing or malformed `CONNECTION_KEY` | `CredentialKeyringError` | Step fails `fatal`; poll backs off; test returns `ok: false`; connection stays `active` | Restore the key/version in the environment, restart the API, retry. No reconnect. |
| Valid key in the keyring but the GCM tag does not match (wrong key value, tampered blob) | `CredentialDecryptError` | Same as above | Confirm the configured key is the one that wrote the row; if it is, restore a clean copy of the blob. Reconnect only as a last resort. |
| Provider answers `401` or a genuine missing-permission error | `ActionError('auth_expired')` | `markCredentialRejected` disables the connection and its triggers | The user reconnects. |

The error is stored in `RunStep.errorMessage` and `WorkflowTrigger.lastError`, so
an operator can see it without the value ever reaching a log or a job payload.
Polls are retried with backoff, so once the key is restored the next poll resumes
normally. There is no automatic health alert for a keyring problem yet.

## Verification

The protected run and the attack are both recorded, so they can be told apart
from a run that never happened:

- The same `count_marker` function returns a hit on the baseline dump and `0` on
  the protected dump. The search works, and the plaintext is truly absent.
- Before the log checks, the script asserts that the API log contains the run's
  `StepRunnerService.claim` span and that the runner log contains the `run-step`
  job. Run 1's step records the provider's `401`. So the token really went
  API → runner → provider while the logs were being captured. The runner ran at
  `debug` level, including `reqwest` and `hyper` connection logs.
- The tamper is shown as a byte value before and after. After it, run 2 fails with
  the integrity message, the runner's provider-call count does not change, and
  the connection row stays `active` with no `last_error`. Provider failures and
  local key failures are therefore distinguishable in the evidence.
- Rotation is shown three ways: the `key_version` column, a successful decrypt
  with only the v2 key, and a refused decrypt with only the v1 key.

## Limits

- **Key and database on the same host.** The key is in the API's environment. An
  attacker with code execution in the API container or with access to the host's
  env file gets both the key and the data. This protects dumps, backups, replicas
  and read-only database access, not a compromised application server. A KMS or
  HSM with envelope encryption would narrow this; it is not implemented.
- **Row binding (connections only).** Connection credentials are AES-GCM
  encrypted with AAD `userId + appId + externalAccountId`, so a blob copied
  from one connection row to another fails the integrity check on use. Rows
  encrypted before binding existed are still readable through a legacy
  no-AAD fallback until `pnpm --filter backend-nestjs run connections:bind-aad`
  re-encrypts them (run it after deploying the binding code; `rotate:key`
  also binds connection rows it rotates). The other `*_enc` columns
  (webhook secrets, OAuth verifiers, MFA seeds) carry no AAD.
- **Decrypted values in memory.** The API holds decrypted credentials while it
  builds a plan, and the runner holds the bearer header for one call. A heap dump
  of either process would contain them.
- **The provider sees the token.** That is how the token is used; a provider-side
  leak is out of scope.
- **Plain-text columns outside this feature.** `push_devices.token` is stored
  in clear (see the dump table). The OIDC client secret moved to
  `client_secret_enc` under the same keyring; the legacy plaintext column
  stays nullable only until `pnpm --filter backend-nestjs run oidc:encrypt-secrets`
  backfills existing rows and nulls it (a follow-up migration can then drop
  it). `rotate:key` does not re-encrypt OIDC client secrets yet: they remain
  readable through `CONNECTION_KEYS_PREVIOUS` after a rotation, unlike the
  columns the rotation job covers.
- **Log check coverage.** The marker search covers one connector (Mastodon, an
  `api_key` token) and one error path (provider `401`). OAuth refresh, a provider
  `5xx` and the Grafana/Loki pipeline are not in this run. The log redaction in
  `src/telemetry/redaction.ts` and `runner-rs/src/redaction.rs` is the second line
  of defense there. Exact-string search also misses a token that is truncated,
  case-changed or re-encoded in a format other than text, hex or base64.
- **Rotation is manual.** No scheduled rotation job exists, and nothing alerts if
  `CONNECTION_KEYS_PREVIOUS` still lists a retired key after the re-encryption.
- **The example key is public.** A deployment that keeps the all-zero key from
  `.env.example` has effectively no encryption. Nothing in the code refuses that
  key.
