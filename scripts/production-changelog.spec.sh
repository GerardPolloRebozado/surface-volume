#!/bin/sh
set -eu

root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
script="$root/scripts/production-changelog.sh"
fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
git -C "$dir" init -b main >/dev/null
git -C "$dir" config user.email ci@example.com
git -C "$dir" config user.name ci
printf 'a\n' >"$dir/a.txt"
git -C "$dir" add a.txt
git -C "$dir" commit -m first >/dev/null
printf 'b\n' >"$dir/b.txt"
git -C "$dir" add b.txt
git -C "$dir" commit -m second >/dev/null
head=$(git -C "$dir" rev-parse HEAD)
short=$(printf '%s' "$head" | cut -c1-7)

notes=$(
  cd "$dir"
  sh "$script" GerardPolloRebozado/surface-volume "$head"
)

printf '%s' "$notes" | grep -q "ghcr.io/gerardpollorebozado/surface-volume/backend:production" || fail "missing production image line"
printf '%s' "$notes" | grep -q "ghcr.io/gerardpollorebozado/surface-volume/backend:${short}" || fail "missing short SHA image line"
printf '%s' "$notes" | grep -qx -- "- second" || fail "missing latest commit without production tag"
printf '%s' "$notes" | grep -qx -- "- first" || fail "missing older commit without production tag"

first=$(git -C "$dir" rev-parse HEAD~1)
git -C "$dir" tag production "$first"
notes=$(
  cd "$dir"
  sh "$script" Acme/Repo "$head"
)
printf '%s' "$notes" | grep -qx -- "- second" || fail "missing commit after production tag"
if printf '%s' "$notes" | grep -qx -- "- first"; then
  fail "changelog included commits before production tag"
fi
printf '%s' "$notes" | grep -q "ghcr.io/acme/repo/web:production" || fail "owner was not lowercased"

magic="$root/.github/workflows/magic_action.yml"
deploy="$root/.github/workflows/deploy.yml"
grep -q 'type=sha,format=short,prefix=' "$magic" || fail "GHCR short SHA tag still has the sha- prefix"
grep -q 'name: GCP after images' "$magic" || fail "main push does not call Deploy after images"
grep -q 'image_tag: ${{ github.sha }}' "$magic" || fail "GCP after images does not pass github.sha"
if grep -q 'workflow_run:' "$deploy"; then
  fail "Deploy still starts from every MAGIC ACTION completion"
fi
run_tf="$root/deploy/gcp/run.tf"
latest=$(grep -c 'TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST' "$run_tf" || true)
[ "$latest" = "3" ] || fail "Cloud Run services must send 100% traffic to LATEST"
grep -q 'serve-latest.sh' "$deploy" || fail "Deploy does not unstick pinned Cloud Run traffic after apply"

printf 'ok\n'
