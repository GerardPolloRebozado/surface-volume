#!/bin/bash
set -euo pipefail
exec > >(tee -a /var/log/surface-observability.log) 2>&1

meta() {
  curl -sf -H "Metadata-Flavor: Google" \
    "http://metadata.google.internal/computeMetadata/v1/instance/attributes/$1"
}

if ! command -v docker >/dev/null 2>&1; then
  apt-get update
  apt-get install -y docker.io docker-compose python3
fi
systemctl enable --now docker

install -d /opt/surface-observability
BUNDLE="$(meta obs-bundle)" python3 - <<'PY'
import base64, gzip, json, os
files = json.loads(gzip.decompress(base64.b64decode(os.environ["BUNDLE"])))
root = "/opt/surface-observability"
for rel, content in files.items():
    path = os.path.join(root, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(content)
PY

password="$(meta grafana-admin-password)"
umask 077
cat > /opt/surface-observability/grafana.env <<EOF
GF_SECURITY_ADMIN_USER=admin
GF_SECURITY_ADMIN_PASSWORD=${password}
GF_USERS_ALLOW_SIGN_UP=false
EOF

cd /opt/surface-observability
docker-compose -f compose.yml up -d
