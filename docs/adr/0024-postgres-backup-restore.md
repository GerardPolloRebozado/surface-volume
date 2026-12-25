# ADR 0024 — Hourly Postgres dumps and a single restore command

- Status: **Accepted**
- Date: 2026-12-23
- Related: [ADR 0018](0018-compose-deployment.md), [ADR 0003](0003-postgresql-database.md), issue #166

## Context

SYS-BACKUP requires timestamped database backups on a schedule, storage outside
the database container, one restore command, a stated worst-case data loss, and
a statement of how third-party tokens in a dump are protected. Postgres is the
source of truth. Redis only delivers jobs. SEC-CRYPTO already stores third-party
tokens as AES-256-GCM ciphertext. SEC-GDPR already documents a 30-day backup
expiry, but no job implemented that claim.

## Decision

- Compose runs a `backup` sidecar next to Postgres. It writes `pg_dump -Fc`
  files to the host directory `backups/`, which is not the Postgres data volume.
- The sidecar dumps immediately on start, then every `BACKUP_INTERVAL_SECONDS`
  (default 3600). Worst-case data loss is one hour plus the dump duration.
- Files older than `BACKUP_RETENTION_DAYS` (default 30) are deleted.
- `bash scripts/backup.sh` takes an on-demand dump with the same naming scheme.
- `bash scripts/restore.sh <dump-file>` is the restore command. It stops the app
  stack when it is running, restores with `pg_restore --clean --if-exists`, and
  starts the app again.
- Kubernetes uses a CronJob on the same hourly schedule and a PVC
  `postgres-backups` that is separate from the Postgres volume.
- Redis is not dumped. After a restore, in-flight queue jobs may be retried;
  delivery is already at-least-once.
- Dump files contain `connections.credentials_enc` and
  `workflow_triggers.webhook_secret_enc` as ciphertext. `CONNECTION_KEY` stays
  in the environment or the cluster Secret and is never written into a dump.
  Restore needs the same key that encrypted the rows.

## Alternatives rejected

- **Cloud SQL automated backups.** The hosted stack exists only while
  `DEPLOY=true` and is destroyed otherwise. The evaluator path is Compose.
- **Dumping Redis.** Redis is not the source of truth. Restoring it would
  replay queue state that Postgres already records.
- **Storing dumps inside the Postgres volume.** Destroying that volume would
  destroy the backups with the data.

## Consequences

- A volume wipe is recoverable only from a dump that still exists under
  `backups/` or the backup PVC.
- Restoring a dump taken before a GDPR erasure brings the erased rows back
  until the operator replays the erasure, within the 30-day retention window.
- `backups/` and `*.dump` are gitignored. Dump files are operational artefacts,
  not repository content.
