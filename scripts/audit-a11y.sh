#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPORTS="$ROOT/docs/accessibility/reports"
WEB_URL="${A11Y_WEB_URL:-http://localhost:4321}"
API_URL="${A11Y_API_URL:-http://localhost:8080}"

prepend_dir() {
  local dir="$1"
  if [[ -n "$dir" && -d "$dir" ]]; then
    PATH="$dir:$PATH"
  fi
}

if [[ -n "${NODE_BIN:-}" ]]; then
  if [[ -d "$NODE_BIN" ]]; then
    prepend_dir "$NODE_BIN"
  elif [[ -x "$NODE_BIN" ]]; then
    prepend_dir "$(dirname "$NODE_BIN")"
  fi
fi
if [[ -n "${JAVA_HOME:-}" ]]; then
  prepend_dir "$JAVA_HOME/bin"
  export JAVA_HOME
fi
ANDROID_SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [[ -n "$ANDROID_SDK" ]]; then
  export ANDROID_HOME="$ANDROID_SDK"
  export ANDROID_SDK_ROOT="$ANDROID_SDK"
  prepend_dir "$ANDROID_SDK/platform-tools"
  prepend_dir "$ANDROID_SDK/emulator"
fi
export PATH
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

if [[ "${A11Y_SKIP_ANDROID:-}" != "1" ]]; then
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
else
  echo "Skipping Android lint (A11Y_SKIP_ANDROID=1)"
fi

echo "Reports written to $REPORTS"
