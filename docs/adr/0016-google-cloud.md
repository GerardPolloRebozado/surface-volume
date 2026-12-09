# ADR 0016 — Host on Google Cloud

- Status: **Accepted**
- Date: 2026-12-02
- Deciders: the team
- Supersedes: [ADR 0005](0005-azure-terraform.md)

## Context

ADR 0005 chose Azure because a small Terraform setup could host the API, Postgres, and the web build, and Azure for Students was a $100 credit. The release workflow now has to publish container images, and the hosted stack still has to exist for the defense.

Google Cloud gives a new account a **$300 Welcome credit for 90 days** ([Free Trial](https://cloud.google.com/free)). That is the grant this decision relies on. It is larger than the $100 in ADR 0005, which is why we move. Google Skills credits and any GitHub Student Developer Pack offer are lab or partner credits; they are not this $300, and they are not part of the budget below. If the Welcome credit was already spent on a personal account, this budget does not apply.

Local development stays Docker Compose. The hosted stack is not a Kubernetes cluster. A local cluster for the defense is [ADR 0017](0017-release-and-local-cluster.md).

## Decision

Publish container images to **GitHub Container Registry**. Host the running stack on **Google Cloud** later, in **europe-west1** (Belgium). Images on GitHub keep the student GCP credit for compute and the database, not for a registry that GitHub already provides.

What exists now:

- **GHCR** receives `backend`, `web`, and `runner` from [`.github/workflows/magic_action.yml`](../../.github/workflows/magic_action.yml). The OpenAPI job in that workflow generates the clients; the image job reuses that artifact. A merge to `dev` tags `dev` (pre-production). A merge to `main` tags `production` and `latest` and updates the GitHub Release named `production`. The matching git tags `dev` and `production` are moved to that commit. Authentication is `GITHUB_TOKEN` (`packages: write`).

What replaces the Azure resources when we deploy, still not built:

- **Cloud Run** for the API and the web app, request-based, minimum instances 0.
- **Cloud Run** for one runner, CPU always allocated, minimum instances 1. The worker has to stay up to consume BullMQ. It cannot scale to zero.
- **Cloud SQL for PostgreSQL**, `db-f1-micro`, single zone, 10 GiB SSD. Same Postgres as ADR 0003. Shared-core instances have no SLA; that is acceptable for the defense.
- **Memorystore for Redis**, Basic, 1 GiB, only once the hosted runner exists. ADR 0005 deferred Redis. The runner now needs it, and this line is most of the bill.
- Terraform in `deploy/gcp/` creates that stack only when `enabled=true`. GitHub variable `DEPLOY` sets that flag. `enabled=false` destroys Cloud Run, Cloud SQL, Memorystore, the VPC connector and the observability VM. The state bucket is not part of that destroy. Grafana is a separate variable, `OBSERVABILITY`, and is created only when that variable and `DEPLOY` are both true. See [ADR 0017](0017-release-and-local-cluster.md).

### Alternatives rejected

- **Stay on Azure.** The shape in ADR 0005 is fine. The student grant is smaller, and the images are already aimed at Artifact Registry.
- **Artifact Registry for images.** It works. It spends GCP credit on storage we already have on GitHub. Images go to GHCR; GCP is for the hosted stack.
- **Memorystore from day one.** The release workflow only pushes images. Paying about $37 a month for a queue with nobody listening is waste. Create Redis with the hosted runner, and delete it after the defense.

## Cost

List prices, before VAT. A month is 730 hours. Cloud SQL and Artifact Registry figures are for **europe-west1** unless noted. Checked on 2 Dec 2026 against the [Cloud SQL](https://cloud.google.com/sql/pricing), [Cloud Run](https://cloud.google.com/run/pricing), [Artifact Registry](https://cloud.google.com/artifact-registry/pricing), and [Memorystore](https://cloud.google.com/memorystore/docs/redis/pricing) pages. The Belgium Redis and disk figures are the billing-catalog rates reported for that region in October 2026; re-check the pricing page before creating those resources. Cloud Run rates below are the published default (request-based and instance-based tables). A European region can be higher.

| Piece | Meter | Month |
|---|---|---|
| GHCR | GitHub Packages, not billed to GCP | $0 on the GCP credit |
| Cloud Run, API and web, scale to zero | free tier: 180,000 vCPU-seconds, 360,000 GiB-seconds, 2 million requests | $0 while the demo is quiet |
| Cloud SQL `db-f1-micro`, single zone | $0.0105 per hour | $7.67 |
| Cloud SQL SSD, 10 GiB | $0.17 per GiB | $1.70 |
| Cloud Run runner, 1 vCPU and 0.5 GiB, CPU always allocated | $0.000018 per vCPU-second, $0.000002 per GiB-second, minus the instance free tier | about $45 |
| Memorystore Redis, Basic, 1 GiB | $0.051 per GiB-hour in Belgium | about $37 |
| **Images only (this workflow)** | | **$0 on GCP** |
| **Hosted demo, worker included** | | **about $90** |

The $300 credit covers the hosted demo for about three months. Images do not spend it. It does not cover a second region, high availability, or a larger Redis. Those each roughly double a line.

Stopping Cloud SQL stops the instance charge and leaves the disk charge. Deleting Memorystore stops its charge the same day. Do both after the defense. A runner left always-on and a Redis left provisioned spend the credit in one quarter with no users.

## Consequences

### Positive

- The credit that pays for the defense is larger than the Azure student grant, and a new account is not billed during the 90-day trial.
- Images live on GitHub. A quiet month does not spend GCP credit on a registry.
- API and web scale to zero. A week with no demo traffic does not keep two web processes billed.
- Image publish uses `GITHUB_TOKEN`. There is no GCP key in the image pipeline.

### Negative

1. **Postgres and Redis do not scale to zero.** Together with the always-on runner they are about $90 a month. The image publish is cheap; forgetting to delete Redis is not.
2. **The runner is the awkward service.** Request-based Cloud Run throttles CPU between requests, and BullMQ needs a process that stays scheduled. We pay for always-allocated CPU, or we later move that one process to a small VM. Either way it is a new ADR if the shape changes.
3. **`db-f1-micro` has no SLA** and about 25 connections. It is a defense database, not a production one.
4. **GHCR packages default to private.** Pulling from a laptop needs `docker login ghcr.io`. Make the three packages public in GitHub Packages if the defense should pull without a token.
5. **One region.** An outage or a bad config in `europe-west1` takes the demo down. We do not add a second region in advance.
