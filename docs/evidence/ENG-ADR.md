# ENG-ADR — Architecture decision records

## Feature

- Identifier: `ENG-ADR`.
- Claim: significant choices are recorded with context, real alternatives, a
  decision and its accepted consequences; each record is dated, carries a status,
  and a superseded record points to its replacement.

## Records

Verified against the tree on 2026-12-07. All 19 records carry a status and a date;
the two former `0007` records remain distinct (renumbered to 0007 and 0026 on
2026-12-30 under #246) and each carries a numbering note. ADR 0016
is the Google Cloud hosting decision; 0017 is OIDC; 0018 is the local Compose path.

| ADR | Date | Status | Subject |
|---|---|---|---|
| 0001 | 2026-11-11 | Accepted | NestJS backend |
| 0002 | 2026-11-11 | Accepted | Kotlin Multiplatform frontend |
| 0003 | 2026-11-11 | Accepted | PostgreSQL with JSONB |
| 0004 | 2026-11-11 | Proposed (deferred) | MongoDB contingency triggers |
| 0005 | 2026-11-12 | Superseded by 0016 | Azure/Terraform plan, never implemented |
| 0006 | 2026-11-12 | Accepted | Prisma ORM |
| 0026-triggers | 2026-11-19 | Proposed | Trigger kinds and service set |
| 0007-workflow-versioned-jsonb | 2026-11-16 | Proposed | **Workflow engine**: immutable JSONB versions |
| 0008 | 2026-11-18 | Proposed | MVP actions |
| 0009 | 2026-11-23 | Proposed | Actions after the MVP |
| 0010 | 2026-11-23 | Accepted | Step queue and external runner |
| 0011 | 2026-11-24 | Accepted | Connections API and Mastodon |
| 0012 | 2026-11-24 | Accepted | OpenTelemetry and Grafana |
| 0013 | 2026-11-30 | Accepted | Discord connector |
| 0014 | 2026-12-01 | Accepted | User-defined HTTP connectors |
| 0015 | 2026-12-07 | Accepted | Public service discovery endpoint |
| 0016 | 2026-12-02 | Accepted | Google Cloud hosting |
| 0017 | 2026-12-07 | Accepted | OIDC login and identity linking |
| 0018 | 2026-12-07 | Accepted | Local Docker Compose deployment |

## Significant records

More than three records are significant; these are the ones to read first.

| ADR | Why it deserved a record | Context / alternatives / decision / consequences |
|---|---|---|
| 0001 | Chooses the application server every other component depends on | NestJS over Spring Boot, six Go routers and Loco; consequences include first-class OpenAPI, a Node performance ceiling and dependency churn |
| 0002 | Commits the whole UI to one cross-platform stack | KMP+Compose over React Native, Dioxus and two separate apps; consequences include a heavy Wasm bundle and an a11y obligation on web |
| 0003 | Fixes the persistence model for users and dynamic workflow configs | PostgreSQL+JSONB over MongoDB and Cassandra; consequences include boundary validation inside JSONB and one engine to operate |
| **0007-workflow-versioned-jsonb** | **Workflow engine** — defines graph layout, immutability and ids | Immutable JSONB versions over normalized node/link tables, a mutable column and autoincrement ids; consequences include exact run history and projection drift risk |
| 0010 | Separates execution from the request and defines the queue contract | BullMQ plus an external Rust runner; consequences include a committed-run-before-enqueue invariant and a sweeper for lost jobs |

Each has a `Context`, a `Decision` with `Alternatives rejected`, and a
`Consequences` section with both positive and negative entries.

## Rejected alternatives are project-specific

None of these alternatives is declared bad in general; each was rejected for
this team, this deadline or this subject:

- **Spring Boot (0001)** — mature and capable; it scored lower for ecosystem
  breadth and team velocity in our weighted matrix.
- **Loco (0001)** — strong on speed and memory safety, but at spike time it was
  young with breaking changes and hand-wired OAuth.
- **React Native (0002)** — a good choice for a JS team; here it would add a JS VM
  on mobile and a second decoder for the shared contract fixtures.
- **MongoDB as primary store (0003/0004)** — 5/5 for JSON, but it removes the
  user/workflow foreign keys and adds a second engine. Kept as a named
  contingency with three measurable triggers, not rejected universally.
- **Normalized `workflow_nodes`/`workflow_links` tables (0007)** — real FKs per
  node, but saving becomes a row diff and every version copies all nodes.
- **Azure/Terraform (0005 → 0016)** — a valid hosted design; no Azure credentials
  or Terraform files were created. ADR 0016 supersedes it for hosting with Google
  Cloud, and ADR 0018 records the local Compose path that actually ships.
- **Kubernetes** — still a separate final-product task (#168), not a claim that
  clusters are a bad idea.

## What the product would look like under a rejected option

- **Spring Boot (0001):** Java services built by Gradle, controllers documented
  with springdoc, the KMP client generated from that spec. Same REST contract,
  different CI and a slower feature turnaround for this team.
- **Normalized workflow tables (0007):** saving a graph diffs node and link rows;
  every version duplicates them; the builder sends the whole graph anyway and
  must reassemble it on every request. Node-level FKs would exist, but the save
  path and migration surface would be much larger.
- **MongoDB primary (0003):** workflow documents in one engine and users in
  another; deleting a user would require a second, explicitly tested cleanup
  path before any document service shipped.
- **Kubernetes (0018):** manifests under `k8s/`, secrets from cluster objects and
  one API replica and two runner replicas behind one entry point — the SYS-K8S work, not the
  deployment we have today.

## Reproduction

```bash
ls docs/adr
for f in docs/adr/*.md; do
  grep -m1 -E 'Status:' "$f"
  grep -m1 -E 'Date:' "$f"
  grep -qi alternatives "$f" || echo "missing alternatives: $f"
done
```

`docs/FEATURE-STATUS.md` §5 records the two stale-source findings that this
cleanup resolved: the duplicate `0007` numbering and the unimplemented Azure
deployment claim.
