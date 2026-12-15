#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/packages/backend-nestjs/.env"
API_PORT="${API_PORT:-8080}"
NGROK_API="http://127.0.0.1:4040"

if ! command -v ngrok >/dev/null 2>&1; then
  echo "ngrok is not installed. Run: brew install ngrok/ngrok/ngrok"
  exit 1
fi

if ! curl -sf "http://127.0.0.1:${API_PORT}/health" >/dev/null; then
  echo "API is not responding on port ${API_PORT}. Start it first:"
  echo "  cd packages/backend-nestjs && DISABLE_CRONS=1 pnpm run start:dev"
  exit 1
fi

if ! curl -sf "$NGROK_API/api/tunnels" >/dev/null 2>&1; then
  echo "Starting ngrok http ${API_PORT} (background)..."
  ngrok http "$API_PORT" --log=stdout >/tmp/surface-ngrok.log 2>&1 &
  sleep 2
fi

HTTPS_URL=""
for _ in $(seq 1 30); do
  JSON="$(curl -sf "$NGROK_API/api/tunnels" 2>/dev/null || true)"
  if [ -n "$JSON" ]; then
    HTTPS_URL="$(printf '%s' "$JSON" | python3 -c "
import json, sys
data = json.load(sys.stdin)
for t in data.get('tunnels', []):
    u = t.get('public_url', '')
    if u.startswith('https://'):
        print(u)
        break
")"
    [ -n "$HTTPS_URL" ] && break
  fi
  sleep 1
done

if [ -z "$HTTPS_URL" ]; then
  echo "Could not get an ngrok HTTPS URL. Common fixes:"
  echo "  1. ngrok config add-authtoken <token>  (from https://dashboard.ngrok.com/get-started/your-authtoken)"
  echo "  2. tail -f /tmp/surface-ngrok.log"
  exit 1
fi

BASE="${HTTPS_URL%/}"
CALLBACK="${BASE}/connections/oauth/callback"

python3 - "$ENV_FILE" "$BASE" <<'PY'
import re
import sys
from pathlib import Path

path = Path(sys.argv[1])
base = sys.argv[2].rstrip("/")
text = path.read_text()
line = f"APP_URL={base}"
if re.search(r"^APP_URL=", text, re.M):
    text = re.sub(r"^APP_URL=.*$", line, text, count=1, flags=re.M)
else:
    text = text.rstrip() + "\n" + line + "\n"
path.write_text(text)
PY

echo ""
echo "Updated APP_URL in packages/backend-nestjs/.env"
echo ""
echo "Restart the API so it picks up APP_URL (Ctrl+C start:dev, then start again)."
echo ""
echo "Register this exact redirect URI everywhere OAuth is used:"
echo "  ${CALLBACK}"
echo ""
echo "Spotify:  https://developer.spotify.com/dashboard → app → Settings → Redirect URIs"
echo "Google:   Cloud Console → APIs & Credentials → OAuth client → Authorized redirect URIs"
echo "Notion:   https://www.notion.so/my-integrations → your integration → OAuth"
echo "Twitch:   https://dev.twitch.tv/console/apps → OAuth Redirect URLs"
echo ""