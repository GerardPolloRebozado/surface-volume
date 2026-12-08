# Private networking: Cloud Run reaches Memorystore Redis on this VPC via the connector.
# Cloud SQL is attached to Run through the Cloud SQL volume (see run.tf), not only through this VPC.

# Custom VPC (no auto subnets) for Redis peering and the serverless connector.
resource "google_compute_network" "main" {
  count                   = var.enabled ? 1 : 0
  name                    = "surface"
  auto_create_subnetworks = false
  depends_on              = [google_project_service.apis]
}

# Regional subnet reserved for future use; Redis peers with the VPC as a whole.
resource "google_compute_subnetwork" "main" {
  count         = var.enabled ? 1 : 0
  name          = "surface"
  ip_cidr_range = "10.10.0.0/20"
  region        = var.region
  network       = google_compute_network.main[0].id
}

# Bridges Cloud Run (managed) to private IPs on the VPC (Redis). Without this, Run cannot open the Redis host.
resource "google_vpc_access_connector" "main" {
  count         = var.enabled ? 1 : 0
  name          = "surface-vpc"
  region        = var.region
  network       = google_compute_network.main[0].name
  ip_cidr_range = "10.8.0.0/28"
  min_instances = 2
  max_instances = 3
  depends_on    = [google_project_service.apis]
}