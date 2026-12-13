# Identity and permissions for Cloud Run workloads.

# Shared service account for all three Run services (backend, web, runner).
resource "google_service_account" "run" {
  count        = var.enabled ? 1 : 0
  account_id   = "surface-run"
  display_name = "Surface Volume Cloud Run"
}

# Lets the backend Cloud SQL Auth proxy sidecar / volume connect to the instance.
resource "google_project_iam_member" "sql" {
  count   = var.enabled ? 1 : 0
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.run[0].email}"
}

# Google-managed account that attaches the VPC connector to Cloud Run revisions.
resource "google_project_iam_member" "vpc_robot" {
  count   = var.enabled ? 1 : 0
  project = var.project_id
  role    = "roles/vpcaccess.user"
  member  = "serviceAccount:service-${data.google_project.current.number}@serverless-robot-prod.iam.gserviceaccount.com"
}