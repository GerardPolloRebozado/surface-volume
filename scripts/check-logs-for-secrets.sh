#!/usr/bin/env bash
set -euo pipefail

# Boot the full Compose stack with a dummy secret derived from .env.example,
# then assert that the dummy never appears in any container log.
# Expects the stack ports to be free. Run from anywhere.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT="${LOG_DIR:-/tmp/opencode}/sys-secrets"
MARK="${SECRET_PROBE:-SYSSECRETS_DUMMY_7f3a9c}"
KEY="$(printf '%-32s' "$MARK" | head -c 32 | base64 | tr -d '\n')"
TMP="$(mktemp -d)"
mkdir -p "$OUT"

sed \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$MARK|" \
  -e "s|^DATABASE_URL=.*|DATABASE_URL=\"postgresql://postgres:$MARK@postgres:5432/surface_volume?schema=public\"|" \
  -e "s|^JWT_SECRET=.*|JWT_SECRET=$MARK-jwt-at-least-32-bytes-long|" \
  -e "s|^INTERNAL_SERVICE_TOKEN=.*|INTERNAL_SERVICE_TOKEN=$MARK|" \
  -e "s|^CONNECTION_KEY=.*|CONNECTION_KEY=$KEY|" \
  -e "s|^GF_SECURITY_ADMIN_PASSWORD=.*|GF_SECURITY_ADMIN_PASSWORD=$MARK|" \
  "$REPO_ROOT/.env.example" > "$TMP/dummy.env"

cat > "$TMP/datastores.yml" <<'EOF'
volumes:
  postgres-data:
    name: surface-secrets-probe-postgres
  redis-data:
    name: surface-secrets-probe-redis
EOF

cat > "$TMP/observability.yml" <<EOF
services:
  grafana:
    env_file:
      - $TMP/dummy.env
EOF

cat > "$TMP/app.yml" <<EOF
services:
  backend:
    env_file:
      - $TMP/dummy.env
  web:
    env_file:
      - $TMP/dummy.env
  runner:
    env_file:
      - $TMP/dummy.env
EOF

cd "$REPO_ROOT"
docker network inspect surface-net >/dev/null 2>&1 || docker network create surface-net >/dev/null

DS=(-f deploy/datastores/docker-compose.yml -f "$TMP/datastores.yml")
OBS=(-f deploy/observability/docker-compose.yml -f "$TMP/observability.yml")
APP=(-f deploy/app/docker-compose.yml -f "$TMP/app.yml")

compose_ds() { docker compose --env-file "$TMP/dummy.env" "${DS[@]}" "$@"; }
compose_obs() { docker compose --env-file "$TMP/dummy.env" "${OBS[@]}" "$@"; }
compose_app() { docker compose --env-file "$TMP/dummy.env" "${APP[@]}" "$@"; }

cleanup() {
  compose_app down >/dev/null 2>&1 || true
  compose_obs down >/dev/null 2>&1 || true
  compose_ds down -v >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

compose_ds up -d >/dev/null
compose_obs up -d >/dev/null
compose_app up -d >/dev/null

for _ in $(seq 1 60); do
  if curl -sf "http://localhost:${BACKEND_HOST_PORT:-8080}/health" >/dev/null; then
    break
  fi
  sleep 2
done
curl -sf "http://localhost:${BACKEND_HOST_PORT:-8080}/health" >/dev/null || {
  echo "backend did not become healthy" >&2
  exit 1
}

for id in $(compose_app ps -q) $(compose_obs ps -q grafana); do
  present="$(docker inspect "$id" --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -c "$MARK" || true)"
  [ "$present" -gt 0 ] || { echo "dummy secret was not injected into $id" >&2; exit 1; }
done

compose_ds logs --no-color > "$OUT/datastores.log" 2>&1
compose_obs logs --no-color > "$OUT/observability.log" 2>&1
compose_app logs --no-color > "$OUT/app.log" 2>&1

echo "log lines: $(cat "$OUT"/*.log | wc -l)"
if grep -Rqi "$MARK" "$OUT"/*.log; then
  echo "FAIL: dummy secret found in logs" >&2
  grep -Rni "$MARK" "$OUT"/*.log >&2
  exit 1
fi
echo "clean: dummy secret present in container env, absent from all logs"
