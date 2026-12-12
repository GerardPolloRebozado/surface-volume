# SYS-HEALTH evidence

Issue: #167 (`chore(sys-health): verify health checks acceptance criteria`)

## Endpoint

- Liveness: `GET /health` -> `{ "status": "ok" }` (no dependency probes)
- Readiness: `GET /health/ready` -> machine-readable per-dependency status

`/health/ready` checks these dependencies separately:

- `database` - Prisma `SELECT 1` probe
- `redis` - Redis `PING`
- `hook_runner` - BullMQ queue worker presence (`queue.getWorkers()`)
- `auth_providers` - configured OIDC providers loaded through `OidcProviderService` (reports provider id/name/issuer host only; no secrets, client secrets, tokens, or connection strings)

Required dependency failures return HTTP `503` with the failing dependency named in `error`/`details`.
`auth_providers` reports configured providers and does not fail readiness by itself when no provider is configured.

## Timeout and safety

- Each dependency probe is bounded to 800 ms (`withTimeout` + Terminus `withTimeout`), so the endpoint answers within 1 s even when a dependency is unreachable.
- Errors are normalized to generic statuses (`down` / `unreachable` / `no_workers`); responses do not include secrets, connection strings, or stack traces.

## Reproduction

Start the app stack (or API + datastores + a runner), then:

```bash
curl -i http://localhost:8080/health/ready
```

Expected shape (values vary by environment):

```json
{
  "status": "ok",
  "info": {
    "database": { "status": "up" },
    "redis": { "status": "up" },
    "hook_runner": { "status": "up", "workers": 1 },
    "auth_providers": {
      "status": "up",
      "configured": 1,
      "providers": [{ "id": "google", "name": "Google", "issuerHost": "accounts.google.com" }],
      "googleOAuthConfigured": true
    }
  },
  "error": {},
  "details": {
    "database": { "status": "up" },
    "redis": { "status": "up" },
    "hook_runner": { "status": "up", "workers": 1 },
    "auth_providers": {
      "status": "up",
      "configured": 1,
      "providers": [{ "id": "google", "name": "Google", "issuerHost": "accounts.google.com" }],
      "googleOAuthConfigured": true
    }
  }
}
```

Stop the database container and call the endpoint again:

```bash
docker compose -f deploy/datastores/docker-compose.yml stop postgres
curl -i http://localhost:8080/health/ready
```

Expected result: HTTP `503`, body names `database` as down, for example:

```json
{
  "status": "error",
  "info": {
    "redis": { "status": "up" },
    "hook_runner": { "status": "up", "workers": 1 },
    "auth_providers": { "status": "up", "configured": 0, "providers": [], "googleOAuthConfigured": false }
  },
  "error": {
    "database": { "status": "down" }
  },
  "details": {
    "database": { "status": "down" },
    "redis": { "status": "up" },
    "hook_runner": { "status": "up", "workers": 1 },
    "auth_providers": { "status": "up", "configured": 0, "providers": [], "googleOAuthConfigured": false }
  }
}
```

Restore the database:

```bash
docker compose -f deploy/datastores/docker-compose.yml start postgres
```

## Automated checks

```bash
pnpm --filter backend-nestjs test -- --runInBand src/health/health.controller.spec.ts src/health/database.health.spec.ts src/health/worker.health.spec.ts src/health/auth-providers.health.spec.ts
```
