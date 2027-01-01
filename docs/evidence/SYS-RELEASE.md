# SYS-RELEASE — Release automation

## Feature

- Identifier: `SYS-RELEASE`
- Issues: #170, related to #133
- Images are published to GHCR by MAGIC ACTION. This note is how an evaluator sees the release, the running version, rollback, and the cost switch.

## What is already true before this feature

A pull request builds `backend`, `web`, and `runner` and does not push. A push to `main` pushes those images once, tagged with the short SHA, `production`, and `latest`. `GET /health` on a stamped image returns `status`, `commit`, and `version`.

## Reproduction

### Images and the README badge

The badge at the top of the README opens the latest MAGIC ACTION run on `main`. After a green main run:

```bash
docker pull ghcr.io/gerardpollorebozado/surface-volume/backend:<short-sha>
```

The same tag exists for `web` and `runner`. Nothing is built on the machine that deploys.

### Production release (merge to `main`)

There is no `vX.Y.Z` tag. Pre-production is a merge to `dev` (image tag `dev`). Production is a merge to `main`.

That `main` run tags images `production`, `latest`, and the short SHA, moves the git tag `production`, and updates the GitHub Release named `production`. The release lists those images, the commits since the previous `production` tag, and the debug APK from the same workflow.

### Running version

```bash
curl -fsS "$BACKEND_URL/health"
curl -fsS "$WEB_URL/api/health"
```

`commit` is the seven-character SHA baked at build time. `version` is `dev` on a `dev` build and `main` on a `main` build. The runner logs the same pair at startup and does not expose HTTP.

### Cost switch

Repository variable `DEPLOY` (Settings → Secrets and variables → Actions → Variables):

| Value | What CI does |
|---|---|
| `false` or unset | `terraform apply -var=enabled=false` destroys Cloud Run, Cloud SQL, Memorystore, the VPC connector, and the observability VM |
| `true` | the same apply creates them and rolls the GHCR tag |

Repository variable `OBSERVABILITY` is the Grafana switch. The VM (collector, Tempo, Prometheus, Loki, Grafana) is created only when `OBSERVABILITY=true` and `DEPLOY=true`. Any other combination destroys that VM and Cloud Run exports no telemetry. The workflow prints `http://<public-ip>:3001`. Log in as `admin`. The password is Secret Manager secret `surface-grafana-admin`:

```bash
gcloud secrets versions access latest --secret=surface-grafana-admin --project=light-scarab-516215-q1
```

The first request can take a few minutes while the VM pulls the images. Local Grafana stays `docker compose -f deploy/observability/docker-compose.yml up -d`.

The state bucket `light-scarab-516215-q1-tfstate` is created once and is not destroyed by the switch. Runtime secrets `JWT_SECRET`, `INTERNAL_SERVICE_TOKEN`, and `CONNECTION_KEY` are GitHub secrets, copied into Secret Manager only while `DEPLOY=true`. They are not in the image or the git history.

```bash
# stop spending
# set DEPLOY=false, then:
gh workflow run deploy.yml --repo GerardPolloRebozado/surface-volume

# start again on the commit that just landed on main (needs DEPLOY=true)
gh workflow run deploy.yml --repo GerardPolloRebozado/surface-volume -f image_tag=<short-sha>
```

A push to `main` runs Deploy after the image job publishes GHCR tags (`production`, `latest`, and the short SHA). That call does not wait for the GitHub Release job. After apply, traffic is forced to the latest Cloud Run revision so a previous rollback cannot keep serving an old image. With `DEPLOY=false` that run only destroys. Monday’s scheduled MAGIC ACTION does not deploy.

### Rollback

Deploy records the Cloud Run revisions that are serving, applies the new tag, sends 100% of traffic to LATEST, then checks `/health` and `/api/health`. If the commit or version does not match, it runs `gcloud run services update-traffic` back to those revisions and the job fails. No one has to click a console button. The next successful apply unsticks that pin.

To show it: deploy a real tag first (so a previous revision exists), then:

```bash
gh workflow run deploy.yml --repo GerardPolloRebozado/surface-volume -f image_tag=does-not-exist
```

The new revision does not become healthy. Traffic returns to the previous revision. `curl` the backend URL again and the `commit` is the previous release.

The first deploy has nothing to roll back to.

### Redeploy an older release

```bash
gh workflow run deploy.yml --repo GerardPolloRebozado/surface-volume -f image_tag=production
```

`DEPLOY` must be `true`. The command does not build. It points Cloud Run at the images already published for `main`. `/health` then reports `version` `main` and that commit.

## Limits

- Google Cloud is created only after `GCP_SA_KEY` can manage Cloud Run, Cloud SQL, Memorystore, Secret Manager, Compute Engine, and the state bucket, and after the three GitHub secrets above exist.
- Destroying the stack deletes the demo database.
- Cloud SQL may keep the name `surface-pg` reserved for a few days after deletion.
- The runner Cloud Run service has an nginx sidecar so the service has a port. The product check is the API `/health`, not that sidecar.
