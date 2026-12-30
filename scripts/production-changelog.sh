#!/bin/sh
set -eu

repository="${1:?}"
head_sha="${2:?}"
short=$(printf '%s' "$head_sha" | cut -c1-7)
owner=$(printf '%s' "$repository" | tr '[:upper:]' '[:lower:]')
prev=$(git rev-parse --verify "refs/tags/production^{commit}" 2>/dev/null || true)

echo "## Images"
echo
for name in backend web runner; do
  echo "- \`ghcr.io/${owner}/${name}:production\`"
  echo "- \`ghcr.io/${owner}/${name}:${short}\`"
done
echo
echo "## Changes"
echo
if [ -n "$prev" ] && [ "$prev" != "$head_sha" ]; then
  git log --pretty=format:'- %s' "${prev}..${head_sha}"
else
  git log --pretty=format:'- %s' -n 50 "$head_sha"
fi
echo
