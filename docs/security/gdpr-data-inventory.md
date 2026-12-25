# SEC-GDPR — personal data inventory

## Scope

Every table in `prisma/schema.prisma` that stores data about an identifiable
person. The authoritative model is the schema; this table is the human-readable
map used during the defence.

| Data | Fields | Purpose | Storage | Retention | On erasure |
|---|---|---|---|---|---|
| Account | `users.email`, `username`, `displayName`, `passwordHash`, `locale`, `timezone`, `preferences` | Authentication and UI preferences | Postgres `users` | Until erasure | Row deleted |
| OIDC identity | `user_identities.provider`, `subject`, `emailAtLink` | Link an external login to the account | Postgres `user_identities` | Until erasure | Deleted with user |
| MFA | `mfa_factors.secretEnc`, `mfa_recovery_codes.codeHash` | Second factor and recovery | Postgres, encrypted `secretEnc` | Until erasure | Deleted with user |
| Delegated tokens | `connections.credentialsEnc`, `keyVersion`, `scopes`, `expiresAt` | Call provider APIs on the user's behalf | Postgres, AES-256-GCM blob | Until disconnect or erasure | **Blob destroyed** by `connection.deleteMany` in the erasure transaction |
| Login history | `login_attempts.identifier`, `ip`, `createdAt`, `success` | Rate limiting and attack detection | Postgres `login_attempts` | Until erasure (no fixed TTL today) | Rows for the user id and the email identifier deleted |
| OAuth/OIDC state | `oauth_states.state`, `codeVerifierEnc`, `redirectUri` | In-flight login/connect flows | Postgres, ~10 minutes by `expiresAt` | Short-lived; deleted with user | Deleted with user |
| Workflows | `workflows.name`, `description`, `workflow_versions.definition` | User-authored automations | Postgres JSONB | Until erasure | Deleted with user (versions cascade after runs) |
| Execution history | `workflow_runs.status`, `errorMessage`, timestamps, `run_steps.inputs/outputs`, `trigger_events.payload` | Run history and debugging | Postgres | **90 days by default**, `RUN_RETENTION_DAYS`, enforced by the nightly prune (`POST /gdpr/retention` for manual replay) | Deleted explicitly before the user row |
| Exports/files | `files.storageKey`, `filename`, `sha256`, `purpose` | Export and run artifacts | Metadata in Postgres, bytes in object storage/local volume | `files.expiresAt` where set | Metadata deleted with user; byte storage lifetime is operational, documented below |
| Shared templates | `templates.title`, `description`, `definition`, `authorId`, `visibility`, `shareToken` | Reusable workflows exported by the user | Postgres JSONB | Until the author erases the account or unpublishes them | `author_id` set to NULL, `share_token` cleared and `visibility` reset to `private`, so old share links stop working |
| Consent proof | `consents.subjectHash`, `kind`, `policyVersion`, `grantedAt` | Prove a policy was accepted | Postgres `consents` | Kept after erasure, de-identified | `user_id` set to NULL; keyed `subjectHash` kept |
| Audit trail | `audit_logs.actorId`, `action`, `targetId`, `metadata`, `createdAt` | Security investigations and proof of action | Append-only Postgres table | Kept after erasure, de-identified | `actor_id` set to NULL; `actor_type = system` rows stay |
| Erasure record | `data_requests.subjectHash`, `type`, `status`, `completedAt` | Proof the request was carried out | Postgres `data_requests` | Kept, de-identified | `user_id` set to NULL; keyed hash kept |

## Deliberately kept data and why

- **Consent proof** and **erasure records** keep a keyed `subjectHash` (HMAC of
  the lowercased email with `CONNECTION_KEY`) and timestamps but no user id or
  email. Removing them would make it impossible to prove a policy was accepted
  or that an erasure happened.
- **Audit logs** are append-only by grant in the migration. `actor_id` is nulled,
  while `actor_type`, `action` and timestamps remain for incident analysis.
- Neither retained set contains a name, email, address or credential.

## Backups

`pg_dump` copies include the rows that existed when they were taken. Deleting an
account removes it from the live database and from every backup taken after the
erasure. A backup taken **before** the erasure still contains the old rows:

- backups are retained for **30 days** by the operational backup job; after that
  the snapshot is expired, so an erased account cannot be restored from it;
- if an older snapshot is restored inside that window, the erasure must be
  replayed (`POST /gdpr/erasure` cannot run without the user row, so the operator
  deletes the restored user's rows using the recorded `subjectHash` and re-runs
  the de-identification queries from the service);
- the `data_requests` row and `audit_logs.gdpr.erasure` entry in the live database
  are the proof that the replay is needed.

The Compose `backup` sidecar and the Kubernetes CronJob `postgres-backup` take
hourly dumps and delete files older than 30 days
([SYS-BACKUP](../evidence/SYS-BACKUP.md)).

## Object storage

`files` currently stores metadata only; no production blob bucket is wired in
this checkout. If a bucket is attached, deleting the metadata row does not delete
the object, so the bucket lifecycle must expire objects on `files.expiresAt` or
on erasure. This is a documented limit, not a claimed implementation.
