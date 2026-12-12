#!/bin/sh
set -eu

project="${GCP_PROJECT:-light-scarab-516215-q1}"
bucket="${TF_STATE_BUCKET:-${project}-tfstate}"

if gcloud storage buckets describe "gs://${bucket}" --project="${project}" >/dev/null 2>&1; then
  echo "state bucket gs://${bucket} already exists"
else
  gcloud storage buckets create "gs://${bucket}" \
    --project="${project}" \
    --location="${GCP_REGION:-europe-west1}" \
    --uniform-bucket-level-access
fi
