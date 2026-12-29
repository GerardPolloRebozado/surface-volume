# SYS-K8S — Container orchestration

## Feature

- Identifier: `SYS-K8S`
- Issue: #168
- Manifests are in `k8s/`. The cluster is local kind. It is not the Google Cloud stack from SYS-RELEASE, and turning `DEPLOY` off does not delete it.

## Reproduction

Requires `kind`, `kubectl`, and a published GHCR tag (default `production`).

```bash
sh k8s/up.sh
# or: IMAGE_TAG=<short-sha> sh k8s/up.sh
```

The script creates the `surface` kind cluster, installs ingress-nginx, and applies the manifests. Configuration is the ConfigMap `surface`. The JWT, internal token, and connection key are the Secret `surface` (local placeholders, the same class of value as `.env.example`, not a production key). Neither is copied into the image.

| URL | What |
|---|---|
| http://localhost:8090 | Web, through the Ingress |
| http://localhost:8080/health | API, through the backend Service node port |

`/health` returns `commit` and `version` for the image tag that was applied.

### One API replica, two runners

The API Deployment asks for 1 replica. It handles many requests per second, so a second copy does not change the demo. The runner Deployment asks for 2 replicas. Each runner executes one workflow at a time, so the second copy is what keeps the queue moving.

```bash
kubectl -n surface get pods -l app=runner
pod=$(kubectl -n surface get pod -l app=runner -o jsonpath='{.items[0].metadata.name}')
kubectl -n surface delete pod "$pod"
kubectl -n surface get pods -l app=runner
```

Deleting one runner leaves the other consuming jobs. A replacement pod is scheduled. The API stays on its single replica at http://localhost:8080/health.

### Broken component

```bash
sh k8s/break-redis.sh
kubectl -n surface get pods
kubectl -n surface describe pod -l app=runner
kubectl -n surface logs -l app=runner --tail=80
kubectl -n surface scale deployment/redis --replicas=1
```

Redis is scaled to zero. The runner logs show it cannot reach the queue. That is the diagnosis from the cluster CLI. Scaling Redis back to 1 restores it. The API liveness probe does not depend on Redis; readiness does (`/health/ready`).

## Limits

The kind node must be able to pull `ghcr.io/gerardpollorebozado/surface-volume/*`. Postgres data is a volume inside the cluster and disappears with `kind delete cluster --name surface`. Hourly dumps go to the separate PVC `postgres-backups` (CronJob `postgres-backup`); restore steps are in [SYS-BACKUP](SYS-BACKUP.md).
