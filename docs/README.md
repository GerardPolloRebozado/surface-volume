# Surface Volume documentation

This is the entry point for the project docs. The Markdown files are browsable
directly on GitHub; no separate site build is required.

## Start here

| Document | Use it for |
|---|---|
| [Root README](../README.md) | Run the stack, ports, commands and first login |
| [Feature status](FEATURE-STATUS.md) | What is actually implemented, with source links and known gaps |
| [Stack decision](../docs/STACK-DECISION.md) | Why the stack was chosen |
| [How to contribute](../HOWTOCONTRIBUTE.md) | Add a connector, action, trigger or control node |

## Architecture and engine

| Document | Use it for |
|---|---|
| [Architecture for agents](agents/architecture.md) | Request/run boundaries and persistence |
| [Workflow engine](agents/workflow-engine.md) | Graph shape, validation, planning and execution |
| [Persistence](persistence.md) | Tables, relations, retention and erasure |
| [MVP review](architecture/mvp.md) | What shipped at MVP and what moved to Final product |
| [Stack recommendation](decision/RECOMMENDATION.md) | Spike results and the weighted matrix |

## Decisions (ADRs)

[`docs/adr/`](adr/) holds the numbered architecture decision records. Recent
ones include [0018 Compose deployment](adr/0018-compose-deployment.md),
[0019 AI node](adr/0019-ai-node.md), [0031 OAuth connect](adr/0031-oauth-connect.md)
[0020 retries and dead letters](adr/0020-retries-idempotency-dead-letters.md)
and [0024 Postgres backup and restore](adr/0024-postgres-backup-restore.md)
and [0036 Gmail SMTP verification](adr/0036-gmail-smtp-verification.md).
The full list with status and date is in the [ADR index](adr/README.md).
Numbers are unique since 2026-12-30 (#246); earlier duplicates from parallel
decisions were renumbered, and each renumbered record keeps its history.

## Evidence

[`docs/evidence/`](evidence/) contains one note per delivered catalogue feature:
[ENG-ASYNC](evidence/ENG-ASYNC.md), [ENG-EXT](evidence/ENG-EXT.md), [ENG-TEMPLATES](evidence/ENG-TEMPLATES.md),
[SEC-GDPR](evidence/SEC-GDPR.md), [SYS-SECRETS](evidence/SYS-SECRETS.md),
[SYS-RELEASE](evidence/SYS-RELEASE.md), [SYS-K8S](evidence/SYS-K8S.md),
[SYS-BACKUP](evidence/SYS-BACKUP.md),
[SYS-OBS](evidence/SYS-OBS.md), [SYS-HEALTH](evidence/SYS-HEALTH.md),
[AI-NODE](evidence/AI-NODE.md), [ENG-ADMIN](evidence/ENG-ADMIN.md),
[ENG-RETRY](evidence/ENG-RETRY.md), [ENG-ADR](evidence/ENG-ADR.md) and
[demo workflow](evidence/demo-workflow.md).
[Security evidence](security/) adds [SSRF](security/ssrf.md),
[dependency scanning](security/dependency-scanning.md) and the
[GDPR data inventory](security/gdpr-data-inventory.md).

## API contracts

| Document | Use it for |
|---|---|
| [Catalogue schema v1](api/catalogue.v1.schema.json) | Machine-readable `GET /about.json` / `GET /apps` response |
| [Template format v1](api/template-format.v1.md) | Portable workflow template files and version policy |
| [OpenAPI contract checks](../README.md#openapi-contract-checks) | Regenerating the Kotlin and TypeScript clients |

## Software reference

| Document | Use it for |
|---|---|
| [Software docs index](software/README.md) | Triggers and actions by service |
| [Triggers](software/triggers/triggers.md) | Trigger types and detection strategy |
| [Actions](software/actions/actions.md) | Action catalogue |
| [i18n](i18n.md) | Supported locales and adding a language |

## For AI coding agents

[`docs/agents/README.md`](agents/README.md) indexes the deep dives, including
[adding a connector](agents/adding-a-connector.md),
[credentials](agents/credentials.md), [frontend](agents/frontend.md),
[testing](agents/testing.md), [commands](agents/commands.md) and
[troubleshooting](agents/troubleshooting.md).
