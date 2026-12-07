#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

missing=0
for name in $(
  grep -rhoE 'process\.env\.[A-Z0-9_]+|std::env::var\("[A-Z0-9_]+"' \
    packages/backend-nestjs/src packages/runner-rs/src \
  | sed -E 's/.*process\.env\.//; s/std::env::var\("//; s/"$//' \
  | sort -u
); do
  if ! grep -q "^${name}=" .env.example; then
    echo "$name"
    missing=1
  fi
done

if [ "$missing" -eq 0 ]; then
  echo "clean: every environment variable read by the source is documented in .env.example"
fi
exit "$missing"
