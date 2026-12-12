#!/bin/sh
set -eu

project="$1"
region="$2"
shift 2

while [ "$#" -ge 2 ]; do
  name="$1"
  revision="$2"
  shift 2
  if [ -z "$revision" ]; then
    echo "no previous revision for ${name}"
    continue
  fi
  gcloud run services update-traffic "$name" \
    --project="$project" \
    --region="$region" \
    --to-revisions="${revision}=100"
done
