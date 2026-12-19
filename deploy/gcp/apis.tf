# GCP project metadata, API enablement, and shared locals (image URLs, public Run URLs).

data "google_project" "current" {
  project_id = var.project_id
}

locals {
  apis = toset([
    "run.googleapis.com",       # Cloud Run
    "sqladmin.googleapis.com",  # Cloud SQL
    "redis.googleapis.com",     # Memorystore Redis
    "vpcaccess.googleapis.com", # Serverless VPC connector
    "secretmanager.googleapis.com",
    "compute.googleapis.com", # VPC network + subnetwork
  ])
  backend_image = "${var.image_prefix}/backend:${var.image_tag}"
  web_image     = "${var.image_prefix}/web:${var.image_tag}"
  runner_image  = "${var.image_prefix}/runner:${var.image_tag}"
  # Deterministic *.run.app hostnames (used for WEB_URL / APP_URL before services exist).
  backend_url = "https://surface-backend-${data.google_project.current.number}.${var.region}.run.app"
  web_url     = "https://surface-web-${data.google_project.current.number}.${var.region}.run.app"
}

# Turn on required APIs once per project (left enabled when stack is destroyed).
resource "google_project_service" "apis" {
  for_each           = local.apis
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}