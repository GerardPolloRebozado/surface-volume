# ADR 0015 — Host on Google Cloud

- Status: **Accepted**
- Date: 2026-12-02
- Deciders: the team
- Supersedes: [ADR 0005](0005-azure-terraform.md)

## Context

ADR 0005 chose Azure because a small Terraform setup could host the API, Postgres, and the web build, and Azure for Students was a $100 credit. The release workflow now has to publish container images, and the hosted stack still has to exist for the defense.

Google Cloud gives a new account a **$300 Welcome credit for 90 days** ([Free Trial](https://cloud.google.com/free)). That is the grant this decision relies on. It is larger than the $100 in ADR 0005, which is why we move. Google Skills credits and any GitHub Student Developer Pack offer are lab or partner credits; they are not this $300, and they are not part of the budget below. If the Welcome credit was already spent on a personal account, this budget does not apply.

Local development stays Docker Compose. Kubernetes stays out.

## Decision

Host the published images and, when we deploy, the running stack on **Google Cloud**, in **europe-west1** (Belgium). One region, so Cloud Run pulls images without cross-region transfer.

What exists now:

- **Artifact Registry**, one Docker repository, receives `backend`, `web`, and `runner` from [`.github/workflows/release.yml`](../../.github/workflows/release.yml). A merge to `dev` tags `dev`. A merge to `main` tags `production` and `latest`. A GitHub Release also tags the version name. The matching git tags `dev` and `production` are moved to that commit.
- GitHub Actions authenticates with a service-account JSON key stored as the `GCP_SA_KEY` secret. The account has `roles/artifactregistry.writer` and nothing else. The registry prefix is the `GCP_ARTIFACT_REGISTRY` variable, for example `europe-west1-docker.pkg.dev/PROJECT_ID/surface-volume`.

What replaces the Azure resources when we deploy, still not built:

- **Cloud Run** for the API and the web app, request-based, minimum instances 0.
- **Cloud Run** for one runner, CPU always allocated, minimum instances 1. The worker has to stay up to consume BullMQ. It cannot scale to zero.
- **Cloud SQL for PostgreSQL**, `db-f1-micro`, single zone, 10 GiB SSD. Same Postgres as ADR 0003. Shared-core instances have no SLA; that is acceptable for the defense.
- **Memorystore for Redis**, Basic, 1 GiB, only once the hosted runner exists. ADR 0005 deferred Redis. The runner now needs it, and this line is most of the bill.
- Terraform can still describe this later. This record does not add the Terraform yet.

### Alternatives rejected

- **Stay on Azure.** The shape in ADR 0005 is fine. The student grant is smaller, and the images are already aimed at Artifact Registry.
- **GitHub Container Registry.** No extra account, but it does not host Postgres, Redis, or the running services, so we would still pick a cloud.
- **Memorystore from day one.** The release workflow only pushes images. Paying about $37 a month for a queue with nobody listening is waste. Create Redis with the hosted runner, and delete it after the defense.

## Cost

List prices, before VAT. A month is 730 hours. Cloud SQL and Artifact Registry figures are for **europe-west1** unless noted. Checked on 2 Dec 2026 against the [Cloud SQL](https://cloud.google.com/sql/pricing), [Cloud Run](https://cloud.google.com/run/pricing), [Artifact Registry](https://cloud.google.com/artifact-registry/pricing), and [Memorystore](https://cloud.google.com/memorystore/docs/redis/pricing) pages. The Belgium Redis and disk figures are the billing-catalog rates reported for that region in October 2026; re-check the pricing page before creating those resources. Cloud Run rates below are the published default (request-based and instance-based tables). A European region can be higher.

| Piece | Meter | Month |
|---|---|---|
| Artifact Registry | 0.5 GB free, then $0.10 per GB | under $1 for a few images |
| Cloud Run, API and web, scale to zero | free tier: 180,000 vCPU-seconds, 360,000 GiB-seconds, 2 million requests | $0 while the demo is quiet |
| Cloud SQL `db-f1-micro`, single zone | $0.0105 per hour | $7.67 |
| Cloud SQL SSD, 10 GiB | $0.17 per GiB | $1.70 |
| Cloud Run runner, 1 vCPU and 0.5 GiB, CPU always allocated | $0.000018 per vCPU-second, $0.000002 per GiB-second, minus the instance free tier | about $45 |
| Memorystore Redis, Basic, 1 GiB | $0.051 per GiB-hour in Belgium | about $37 |
| **Images only (this workflow)** | | **under $1** |
| **Hosted demo, worker included** | | **about $90** |

The $300 credit covers the hosted demo for about three months, or the image registry alone for the whole trial. It does not cover a second region, high availability, or a larger Redis. Those each roughly double a line.

Stopping Cloud SQL stops the instance charge and leaves the disk charge. Deleting Memorystore stops its charge the same day. Do both after the defense. A runner left always-on and a Redis left provisioned spend the credit in one quarter with no users.

## Consequences

### Positive

- The credit that pays for the defense is larger than the Azure student grant, and a new account is not billed during the 90-day trial.
- Artifact Registry has no daily registry fee. A quiet month of images stays inside, or just past, the free 0.5 GB.
- API and web scale to zero. A week with no demo traffic does not keep two web processes billed.
- The release workflow only needs one secret and one variable. It does not need a cloud password in the repo.

### Negative

1. **Postgres and Redis do not scale to zero.** Together with the always-on runner they are about $90 a month. The image publish is cheap; forgetting to delete Redis is not.
2. **The runner is the awkward service.** Request-based Cloud Run throttles CPU between requests, and BullMQ needs a process that stays scheduled. We pay for always-allocated CPU, or we later move that one process to a small VM. Either way it is a new ADR if the shape changes.
3. **`db-f1-micro` has no SLA** and about 25 connections. It is a defense database, not a production one.
4. **The GitHub credential is a JSON key.** ADR 0005 preferred a federated login with no stored key. A key with only Artifact Registry Writer is enough for this workflow. Workload Identity Federation replaces it when the deploy pipeline can. If the key leaks, delete it in IAM and mint another. It never goes in git.
5. **One region.** An outage or a bad config in `europe-west1` takes the demo down. We do not add a second region in advance.
