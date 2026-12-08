# SYS-K8S — Container orchestration

## Feature

- Identifier: `SYS-K8S`
- Issue: #168
- Manifests are in `k8s/`. The cluster is local kind. It is not the Google Cloud stack from SYS-RELEASE, and turning `DEPLOY` off does not delete it.

## Reproduction

Requires `kind`, `kubectl`, and a published GHCR tag (default `production`).

```bash
sh k8s/up.sh
# or: IMAGE_TAG=<short-sha-or-vX.Y.Z> sh k8s/up.sh
```

The script creates the `surface` kind cluster, installs ingress-nginx, and applies the manifests. Configuration is the ConfigMap `surface`. The JWT, internal token, and connection key are the Secret `surface` (local placeholders, the same class of value as `.env.example`, not a production key). Neither is copied into the image.

| URL | What |
|---|---|
| http://localhost:8090 | Web, through the Ingress |
| http://localhost:8080/health | API, through the backend Service node port |

`/health` returns `commit` and `version` for the image tag that was applied.

### Two API replicas

```bash
kubectl -n surface get pods -l app=backend
kubectl -n surface delete pod -l app=backend
curl -fsS http://localhost:8080/health
```

The Deployment asks for 2 replicas. Deleting one pod leaves the other serving. A replacement pod is scheduled. The curl still returns `status` `ok` while at least one pod is ready.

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

The kind node must be able to pull `ghcr.io/gerardpollorebozado/surface-volume/*`. Postgres data is a volume inside the cluster and disappears with `kind delete cluster --name surface`.
