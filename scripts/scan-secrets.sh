#!/usr/bin/env bash
set -euo pipefail

# Scan the working tree and the full git history for secrets.
# Requires gitleaks: nix-shell -p gitleaks --run 'bash scripts/scan-secrets.sh'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT="${LOG_DIR:-/tmp/opencode}"
CONFIG="$REPO_ROOT/.gitleaks.toml"

command -v gitleaks >/dev/null || { echo "gitleaks not found" >&2; exit 1; }
mkdir -p "$OUT"
cd "$REPO_ROOT"

echo "=== working tree ==="
gitleaks detect --no-git --config "$CONFIG" --no-banner --redact \
  --report-format json --report-path "$OUT/gitleaks-tree.json"

echo "=== git history ==="
gitleaks detect --config "$CONFIG" --no-banner --redact \
  --log-opts=--all --report-format json --report-path "$OUT/gitleaks-history.json"

echo "clean: no secrets in the working tree or git history"
