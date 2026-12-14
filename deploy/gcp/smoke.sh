#!/bin/sh
set -eu

url="$1"
expect_commit="${2:-}"
expect_version="${3:-}"

body=$(curl -fsS --retry 18 --retry-delay 10 --retry-all-errors "$url")
printf '%s\n' "$body"
here=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
BODY="$body" EXPECT_COMMIT="$expect_commit" EXPECT_VERSION="$expect_version" \
  python3 "$here/check-health.py"
