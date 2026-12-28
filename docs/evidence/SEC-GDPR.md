# SEC-GDPR — Personal data compliance

## Feature

- Identifier: `SEC-GDPR`.
- Claim: an authenticated user can export all personal data in a machine-readable
  file, erase their account so no personal row remains, and execution history is
  retained only for a documented, enforced period.

## Attack scenario

An evaluator registers a user, links an external identity, connects a service,
runs a workflow and then asks for erasure. Without the feature, the encrypted
provider tokens stay in `connections`, the email stays in `login_attempts`, and
past runs remain indefinitely. With the feature, the export contains no
credentials and the erasure transaction deletes or de-identifies every row that
can identify the person.

## Reproduction

The full live flow is one command against a running API and its Postgres
container:

```bash
bash scripts/verify-gdpr.sh
```

It uses a synthetic `gdpr-proof-<timestamp>@example.com` account, writes evidence
to `/tmp/opencode/sec-gdpr`, and prints the export, retention result, erasure
result and four SQL checks. The web UI exposes the same calls on Settings →
"Your data": "Export my data" downloads the JSON blob and "Delete my account"
asks for confirmation before calling `POST /gdpr/erasure`.

Unit tests cover redaction, retention cutoff and the erasure transaction:

```bash
pnpm --filter backend-nestjs run test -- src/gdpr --runInBand
pnpm --filter backend-nestjs run test:openapi
```

## Observed evidence

`bash scripts/verify-gdpr.sh` on 2026-12-12:

| Check | Result |
|---|---|
| `GET /gdpr/export` | `200`, `schemaVersion: 1`, user email present, arrays of identities/connections/workflows/runs/consents/audit |
| Credential-like fields in export | `0` matches for `credentialsEnc`, `accessToken`, `refreshToken`, `passwordHash` |
| `POST /gdpr/retention` | `200` with `cutoff` = now − 90 days, `runsDeleted`, `payloadsCleared` |
| `POST /gdpr/erasure` | `200`, `status: done`, a keyed `subjectHash`, deletion counts |
| `users` row after erasure | `0` |
| `data_requests` row | `erasure \| done \| user_id IS NULL` |
| `audit_logs` row | `gdpr.erasure \| actor_id IS NULL` |
| `login_attempts` for that email | `0` |

`pnpm test:backend` — 82 suites / 550 tests pass; `test:openapi` — 36 tests pass,
including `GET /gdpr/export`, `POST /gdpr/erasure` and `POST /gdpr/retention`.

## Protection

- `GET /gdpr/export` selects explicit columns. Workflow definitions pass through
  `redactDefinition`, which removes `credentialId`, `credentials`, `secret`,
  `token`, `authorization`, `apiKey`, `password` and `webhook` at any depth.
- `POST /gdpr/erasure` runs in one Prisma transaction: delete old runs, disable
  workflows, delete connections (destroying the AES-256-GCM credential blobs),
  delete login attempts by user id and email, null `user_id` on consents and data
  requests, null `actor_id` on audit logs, null author/creator ids on templates
  and versions, write an erasure request and audit row, then delete the user so
  the remaining `onDelete: Cascade` relations disappear.
- Retention is enforced by `GdprService.prune`: `workflow_runs` older than
  `RUN_RETENTION_DAYS` (90 by default) are deleted and old `trigger_events.payload`
  values are nulled while the dedup key stays. The nightly job is skipped when
  `DISABLE_CRONS=1`; an authenticated `POST /gdpr/retention` applies it on demand.
- The inventory is in [`docs/security/gdpr-data-inventory.md`](../security/gdpr-data-inventory.md),
  including what is deliberately kept and why.

## Verification

`scripts/verify-gdpr.sh` distinguishes an executed erasure from an unexecuted one:
it asserts the export returned the user's email, then asserts the user row is gone
and the de-identified proof rows exist. A deliberately failed erasure (unknown
user id) returns `404` from the unit test path and leaves the rows untouched.

## Limits

- Provider-side token revocation is **not** implemented: no connector in this
  checkout exposes a revoke endpoint. The stored encrypted tokens are destroyed,
  connections are deleted and dependent workflows are disabled, but a provider
  may keep an issued token valid until its own expiry. Documented rather than
  claimed.
- The web client implements export and erasure; the Kotlin client does not expose
  these settings, so an evaluator must use the web UI or the API for this feature.
- Backup copies taken before an erasure still contain the old rows until the
  30-day backup expiry enforced by the Compose sidecar and the Kubernetes
  CronJob ([SYS-BACKUP](SYS-BACKUP.md)); restoring such a snapshot requires
  replaying the erasure.
- `files` stores metadata only; no object-storage bucket is wired here. If one is
  attached, its lifecycle must expire objects separately.
- Login attempts have no time-based TTL in the schema today; they are removed at
  erasure. Adding a rolling TTL is follow-up work.
