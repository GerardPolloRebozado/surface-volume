# BullMQ queue for the runner (same role as redis in deploy/datastores).
# Private IP on the VPC; backend and runner reach it through the VPC connector.

resource "google_redis_instance" "main" {
  count              = var.enabled ? 1 : 0
  name               = "surface-redis"
  tier               = "BASIC"
  memory_size_gb     = 1
  region             = var.region
  redis_version      = "REDIS_7_0"
  connect_mode       = "DIRECT_PEERING"
  authorized_network = google_compute_network.main[0].id

  depends_on = [google_project_service.apis]

  timeouts {
    create = "30m"
    delete = "30m"
  }
}