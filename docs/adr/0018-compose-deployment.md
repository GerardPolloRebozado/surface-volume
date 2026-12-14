# ADR 0018 — Docker Compose is the shipped deployment path

- Status: **Accepted**
- Date: 2026-12-07
- Deciders: the team
- Companion to [0016-google-cloud.md](0016-google-cloud.md); supersedes the unimplemented local deployment claim in [0005-azure-terraform.md](0005-azure-terraform.md)

## Context

ADR 0005 chose Azure with Terraform, but no Terraform files, cloud resources or
credentials were ever created. The product that actually ships is three Compose
projects: datastores, the app (API, SSR web, runners) and observability. This
record makes the shipped path explicit so the unimplemented cloud plan is not
mistaken for the deployment the evaluator can run.

## Decision

Docker Compose is the deployment target for 1.0:

- `deploy/datastores/docker-compose.yml` publishes Postgres on 5433 and Redis on
  6380 for local work.
- `deploy/app/docker-compose.yml` builds the backend, web and runner images from
  their Dockerfiles, loads secrets through `env_file: ../../.env`, joins the
  external `surface-net` network and supports `--scale runner=N`.
- The app project also has a one-shot `mobile` service
  (`packages/frontend-kmp/Dockerfile`, `linux/amd64`) that builds the debug APK into
  `dist/android/client.apk`; the web mounts that folder read-only and serves it at
  `/client.apk`. The GHCR override puts `mobile` behind the `apk` profile because no
  mobile image is published.
- `deploy/observability/docker-compose.yml` provides Grafana, Tempo, Loki,
  Prometheus and the OTLP collector.
- README §1 gives the full fresh-clone order, including the gitignored generated
  Prisma client and API clients. The backend image runs `prisma migrate deploy`
  in its entrypoint.
- Secrets reach containers as environment variables from the ignored root `.env`;
  no image bakes a credential (see SYS-SECRETS evidence).

No Azure resources, Terraform state or cloud credentials exist. Publishing
versioned images, tagged release/rollback and a hosted URL are tracked by
SYS-RELEASE (#170), not claimed here.

### Alternatives rejected

* **Azure with Terraform (ADR 0005).** A reasonable hosted design, but it was
  never implemented and would add cloud credentials and state management to a
  four-person project. Kept in the record, not claimed as the running system.
* **Kubernetes (SYS-K8S, #168).** A cluster would give us replicas and a single
  entry point, but it needs an operator and is still a separate final-product
  task. Compose is what the evaluator can run today.
* **Running the processes directly on the host.** Useful for API development and
  documented in the backend README, but not reproducible across machines and it
  would leak local ports and credentials into each developer's setup.

## Consequences

- One documented command set starts the whole product; the log-scan evidence
  re-creates a fresh clone from `.env.example` and boots all three projects.
- Hosted deployment, image publishing, health-gated rollout and rollback remain
  open work in SYS-RELEASE. This ADR does not close those criteria.
- Adding Kubernetes later needs a new ADR that states which Compose interfaces
  (env files, network, published ports) it replaces.
