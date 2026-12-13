# Values the Deploy workflow reads after apply (smoke tests, docs). Empty when enabled=false.

output "backend_url" {
  value = var.enabled ? google_cloud_run_v2_service.backend[0].uri : ""
}

output "web_url" {
  value = var.enabled ? google_cloud_run_v2_service.web[0].uri : ""
}

output "image_tag" {
  value = var.image_tag
}

output "enabled" {
  value = var.enabled
}

output "observability_enabled" {
  value = local.observability_enabled
}

output "grafana_url" {
  value = join("", [for instance in google_compute_instance.observability : "http://${instance.network_interface[0].access_config[0].nat_ip}:3001"])
}