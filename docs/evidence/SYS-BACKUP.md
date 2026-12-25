# SYS-BACKUP — Backup and restore

Issue: #166 (`feat(sys-backup): implement backup and restore`)

## What exists

- Hourly `pg_dump -Fc` of Postgres, written outside the database container.
- Compose sidecar `backup` in `deploy/datastores/docker-compose.yml` writes
  `backups/surface_volume-YYYYMMDDTHHMMSSZ.dump` on the host.
- On-demand dump: `bash scripts/backup.sh`.
- Restore: `bash scripts/restore.sh <dump-file>`.
- Kubernetes CronJob `postgres-backup` writes the same dump format to PVC
  `postgres-backups`.
- Redis is not backed up. Postgres is the source of truth.

Worst-case data loss is **one hour** plus the time the dump itself takes, because
the schedule interval is 3600 seconds. Dumps older than **30 days** are deleted.

Third-party tokens in a dump are AES-256-GCM ciphertext in
`connections.credentials_enc` and `workflow_triggers.webhook_secret_enc`
([SEC-CRYPTO](../security/encryption-at-rest.md)). `CONNECTION_KEY` is not in the
dump. Restore needs the same key that encrypted the rows.

Decision record: [ADR 0024](../adr/0024-postgres-backup-restore.md).

## Reproduction

Start from the repo root with Docker. Create the network once if needed.

```bash
docker network create surface-net
docker compose -f deploy/datastores/docker-compose.yml up -d
ls -l backups/
```

The sidecar dumps as soon as Postgres is healthy. `ls` shows a timestamped
`.dump` file. An extra dump:

```bash
bash scripts/backup.sh
```

Create a user (or any row you can recognise), then take a dump:

```bash
docker compose -f deploy/app/docker-compose.yml up -d --build
curl -fsS -X POST http://localhost:8080/auth/sign-up \
  -H 'content-type: application/json' \
  -d '{"username":"backupdemo","email":"backup-demo@example.com","password":"long-enough-password-123"}'
bash scripts/backup.sh
```

Destroy the database volume:

```bash
docker compose -f deploy/app/docker-compose.yml stop
docker compose -f deploy/datastores/docker-compose.yml down -v
docker compose -f deploy/datastores/docker-compose.yml up -d
```

Restore the dump taken before the wipe (use the filename `ls backups/` printed):

```bash
bash scripts/restore.sh backups/surface_volume-YYYYMMDDTHHMMSSZ.dump
curl -fsS http://localhost:8080/health
curl -fsS -X POST http://localhost:8080/auth/sign-in \
  -H 'content-type: application/json' \
  -d '{"email":"backup-demo@example.com","password":"long-enough-password-123"}'
```

Sign-in succeeds with the account that existed before the wipe.

A dump of `connections` must not contain a live token. After connecting an
account, `pg_dump` shows ciphertext in `credentials_enc`, not the provider token.

## Automated check

```bash
bash scripts/verify-backup.sh
```

The script boots a throwaway Postgres, migrates, inserts a marker and a
ciphertext connection, dumps, drops the database, restores, and asserts the
marker is back and a planted plaintext token is absent from the dump.

## Kubernetes restore

```bash
kubectl -n surface scale deployment/backend --replicas=0
kubectl -n surface scale deployment/runner --replicas=0
kubectl -n surface get cronjob postgres-backup
kubectl -n surface create job --from=cronjob/postgres-backup postgres-backup-now
```

Copy a dump off the backup PVC, copy it into the Postgres pod, then:

```bash
kubectl -n surface exec deploy/postgres -- \
  pg_restore -U postgres -d surface_volume --clean --if-exists --no-owner --no-acl /tmp/restore.dump
kubectl -n surface scale deployment/backend --replicas=1
kubectl -n surface scale deployment/runner --replicas=2
```

## Limits

- Cloud SQL on the optional `DEPLOY=true` stack is out of scope; that stack is
  destroyed when `DEPLOY=false`.
- A dump taken before an erasure still contains the erased rows until the
  30-day retention deletes it. Restoring that dump requires replaying the
  erasure ([GDPR inventory](../security/gdpr-data-inventory.md)).
