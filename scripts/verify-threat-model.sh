#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PG="${PG_CONTAINER:-surface-datastores-postgres-1}"
OUT="${LOG_DIR:-/tmp/opencode}/sec-threat"

mkdir -p "$OUT"
bash "$SCRIPT_DIR/verify-ssrf.sh" > "$OUT/ssrf.txt" 2>&1
echo "=== step 2-3: SSRF replay ==="
tail -12 "$OUT/ssrf.txt"

echo "=== step 2: replay the unsafe plan against the real guard ==="
(
  cd "$SCRIPT_DIR/../packages/backend-nestjs"
  pnpm run build > /dev/null
  node -e "const { PrismaService } = require('./dist/prisma/prisma.service'); const { PlanEgressService } = require('./dist/connections/plan-egress'); (async () => { const prisma = new PrismaService({ getOrThrow: () => process.env.DATABASE_URL }); try { await new PlanEgressService(prisma).assertPlan({ calls: [{ id: 'c1', method: 'GET', url: 'http://169.254.169.254/latest/meta-data' }] }, { targetType: 'threat_probe', targetId: 'step-1' }); } catch (error) { console.log('blocked:', error.message); } await prisma.\$disconnect(); })();"
)

echo "=== detection indicator 1: blocked-egress audit rows ==="
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "select action, count(*) from audit_logs where action='security.ssrf.blocked' group by action;"

echo "=== detection indicator 2: admin response audit rows ==="
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "select action, count(*) from audit_logs where action in ('admin.user.suspend','admin.user.reactivate') group by action;"

echo "=== delegated grants visible to an operator ==="
docker exec "$PG" psql -U postgres -d surface_volume -Atc \
  "select action, count(*) from audit_logs where action='connection.grant' group by action;"

echo "evidence written to $OUT"
