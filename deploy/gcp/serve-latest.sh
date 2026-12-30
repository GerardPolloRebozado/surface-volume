#!/bin/sh
set -eu

project="$1"
region="$2"
shift 2

for name in "$@"; do
  gcloud run services update-traffic "$name" \
    --project="$project" \
    --region="$region" \
    --to-latest
done
