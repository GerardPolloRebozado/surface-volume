# ADR index

Architecture decision records. Numbers are unique since the 2026-12-30 renumbering under #246; earlier duplicate numbers (0007, 0015, 0016, 0017, 0019, 0021) were historical collisions between parallel records.

| ADR | Title | Status | Date |
|---|---|---|---|
| [0001](0001-nestjs-backend.md) | Use NestJS for the backend | Accepted | 2026-11-11 |
| [0002](0002-kotlin-multiplatform-frontend.md) | Use Kotlin Multiplatform (Compose) for the frontend | Accepted | 2026-11-11 |
| [0003](0003-postgresql-database.md) | Use PostgreSQL as the primary database | Accepted | 2026-11-11 |
| [0004](0004-mongodb-workflow-json-future.md) | Do NOT adopt MongoDB now, keep it as a contingency for workflow JSON | Proposed | 2026-11-11 |
| [0005](0005-azure-terraform.md) | Deploy on Azure with Terraform | Superseded | 2026-11-12 |
| [0006](0006-orm.md) | Database ORM decision | Accepted | 2026-11-12 |
| [0007](0007-workflow-versioned-jsonb.md) | Store workflows as immutable JSONB versions, with UUID keys | Accepted | 2026-11-16 |
| [0008](0008-mvp-actions.md) | MVP actions | Accepted | 2026-11-18 |
| [0009](0009-remaining-actions.md) | Actions after the MVP | Proposed | 2026-11-23 |
| [0010](0010-step-queue.md) | Step queue and external runner | Accepted | 2026-11-23 |
| [0011](0011-connections-and-mastodon.md) | Connections API and the Mastodon app | Accepted | 2026-11-24 |
| [0012](0012-observability.md) | Self-hosted OpenTelemetry and Grafana stack | Accepted | 2026-11-24 |
| [0013](0013-discord-connector.md) | Discord connector | Accepted | 2026-11-30 |
| [0014](0014-custom-connectors.md) | User-defined HTTP connectors | Accepted | 2026-12-01 |
| [0015](0015-shared-app-webhook-endpoint.md) | Per-Slack-app webhook endpoint | Accepted | 2026-12-02 |
| [0016](0016-google-cloud.md) | Host on Google Cloud | Accepted | 2026-12-02 |
| [0017](0017-oidc-login.md) | OIDC login and identity linking | Unknown | 2026-12-07 |
| [0018](0018-compose-deployment.md) | Docker Compose is the shipped deployment path | Accepted | 2026-12-07 |
| [0019](0019-ai-node.md) | AI node behind a model abstraction | Accepted | 2026-12-12 |
| [0020](0020-retries-idempotency-dead-letters.md) | Retries, idempotency keys and dead letters | Accepted | 2026-12-14 |
| [0021](0021-ai-providers.md) | The AI connection chooses its provider | Accepted | 2026-12-14 |
| [0022](0022-prompt-versions-as-files.md) | Prompt versions are committed files | Accepted | 2026-12-15 |
| [0023](0023-template-visibility.md) | Template visibility and share links | Accepted | 2026-12-19 |
| [0024](0024-postgres-backup-restore.md) | Hourly Postgres dumps and a single restore command | Accepted | 2026-12-23 |
| [0025](0025-validated-requests-and-admin-operations.md) | Validated requests and administrator-only operations | Accepted | 2026-12-29 |
| [0026](0026-triggers.md) | Triggers decision | Accepted | 2026-11-19 |
| [0027](0027-discovery-endpoint.md) | Public service discovery endpoint | Accepted | 2026-12-07 |
| [0028](0028-administration-area.md) | Administration area | Unknown | 2026-12-07 |
| [0029](0029-webhook-subscription-lifecycle.md) | Webhook subscription lifecycle | Accepted | 2026-12-07 |
| [0030](0030-release-and-local-cluster.md) | Release switch and local Kubernetes | Accepted | 2026-12-07 |
| [0031](0031-oauth-connect.md) | Delegated OAuth connect | Unknown | 2026-12-13 |
| [0032](0032-credential-keyring.md) | Versioned keyring for encrypted credentials | Accepted | 2026-12-14 |
| [0033](0033-canvas-builder.md) | Canvas workflow builder on the web | Accepted | 2026-12-15 |
| [0034](0034-corrective-alternatives-for-scale-and-secrets.md) | Corrective alternatives if scale or security requirements change | Proposed | 2026-12-31 |
| [0035](0035-evaluation-as-files.md) | Model evaluation is a committed labelled set and committed reports | Accepted | 2026-12-23 |
| [0036](0036-gmail-smtp-verification.md) | Verification mail is sent through Gmail SMTP | Accepted | 2026-12-30 |
