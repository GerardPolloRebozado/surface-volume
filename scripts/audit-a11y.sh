#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPORTS="$ROOT/docs/accessibility/reports"
WEB_URL="${A11Y_WEB_URL:-http://localhost:4321}"
API_URL="${A11Y_API_URL:-http://localhost:8080}"
JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
NODE_BIN="${NODE_BIN:-/opt/homebrew/opt/node@24/bin}"

export PATH="$NODE_BIN:$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
export JAVA_HOME ANDROID_HOME ANDROID_SDK_ROOT="$ANDROID_HOME"
export A11Y_WEB_URL="$WEB_URL" A11Y_API_URL="$API_URL"
unset PLAYWRIGHT_BROWSERS_PATH

mkdir -p "$REPORTS"

if ! curl -sf "$API_URL/health" >/dev/null; then
  echo "API is not reachable at $API_URL" >&2
  exit 1
fi
if ! curl -sf "$WEB_URL/signin" >/dev/null; then
  echo "Web client is not reachable at $WEB_URL" >&2
  exit 1
fi

cd "$ROOT/tools/a11y"
if [[ ! -d node_modules ]]; then
  npm install
fi
npx playwright install chromium

node contrast.mjs | tee "$REPORTS/contrast.txt"
node web-audit.mjs | tee "$REPORTS/web-audit.txt"

cd "$ROOT/packages/frontend-kmp"
./gradlew :androidApp:lintDebug :shared:jvmTest
if [[ -f androidApp/build/reports/lint-results-debug.xml ]]; then
  cp androidApp/build/reports/lint-results-debug.xml "$REPORTS/android-lint.xml"
fi
if [[ -f androidApp/build/reports/lint-results-debug.html ]]; then
  cp androidApp/build/reports/lint-results-debug.html "$REPORTS/android-lint.html"
fi
if [[ -f shared/build/reports/lint-results-debug.xml ]]; then
  cp shared/build/reports/lint-results-debug.xml "$REPORTS/android-shared-lint.xml"
fi

echo "Reports written to $REPORTS"
