# ADR 0017 — Release switch and local Kubernetes

- Status: **Accepted**
- Date: 2026-12-07
- Deciders: the team
- Related: [ADR 0016](0016-google-cloud.md), issues #170 and #168

## Context

SYS-RELEASE needs a hosted stack that runs the images already published to GHCR, checks that the running commit matches the release, and puts the previous revision back when that check fails. The same stack costs about $90 a month if it is left up. SYS-K8S needs a Kubernetes cluster an evaluator can break and inspect. Putting that cluster on GKE would keep the bill even after the defense, and ADR 0016 already kept Kubernetes out of the hosted path.

## Decision

One GitHub Actions variable, `DEPLOY`, chooses whether Terraform creates the paid Google Cloud stack.

- `DEPLOY=true` runs `terraform apply -var=enabled=true`. Cloud Run, Cloud SQL, Memorystore and the VPC connector are created or updated. Images are GHCR tags. The job curls `/health` and the web `/api/health`. Both must report the commit and version baked into that image. If they do not, the job sends Cloud Run traffic back to the previous revisions and fails.
- `DEPLOY=false` runs the same apply with `enabled=false`. Those resources are destroyed, including the observability VM if it was up. The demo database goes with them. The Terraform state bucket is not destroyed, so the next `true` can apply again.
- A second variable, `OBSERVABILITY`, creates the Grafana stack (collector, Tempo, Prometheus, Loki, Grafana) on one VM. It is applied only when `OBSERVABILITY=true` and `DEPLOY=true`. Either value left false destroys that VM and Cloud Run stops exporting telemetry. The admin password is Secret Manager secret `surface-grafana-admin`.
- The default in Terraform is `enabled=false` and `observability=false`. A laptop apply does not create the stack.
- A merge to `main` is the production release. MAGIC ACTION tags images `production`, `latest`, and the short SHA, moves the git tag `production`, and updates the GitHub Release named `production` with the changelog since the previous production tag and the debug APK. A merge to `dev` is the pre-production channel (`dev` image tag and git tag only).
- Kubernetes lives in `k8s/` and runs on a local kind cluster. It pulls the same GHCR tags. It is not created by the Google Cloud apply.

## Consequences

Turning the variable off is the way to stop the bill. Turning it on again starts from an empty database. The first successful deploy has no previous revision to restore. A later failed deploy does. Cloud SQL names stay reserved for a few days after deletion; if a recreate fails on the name `surface-pg`, wait for that reservation or delete it in the console.
