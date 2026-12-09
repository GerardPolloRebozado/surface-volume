# Grafana, Tempo, Prometheus, Loki and the OpenTelemetry collector.
# Created only when the app stack is up (enabled) and observability is requested.
# A single VM runs the same Compose services as deploy/observability, because
# Cloud Run exposes one port and these processes talk to each other by name.
# Turning either switch off destroys the VM, its disk and its public IP.

locals {
  observability_enabled   = var.enabled && var.observability
  otel_collector_endpoint = "http://10.10.0.10:4318"
  observability_files = {
    "compose.yml"                                      = file("${path.module}/observability-compose.yml")
    "collector/otel-collector-config.yaml"             = file("${path.module}/../../observability/collector/otel-collector-config.yaml")
    "tempo/tempo.yaml"                                 = file("${path.module}/../../observability/tempo/tempo.yaml")
    "loki/loki-config.yaml"                            = file("${path.module}/../../observability/loki/loki-config.yaml")
    "prometheus/prometheus.yml"                        = file("${path.module}/../../observability/prometheus/prometheus.yml")
    "grafana/provisioning/datasources/datasources.yml" = file("${path.module}/../../observability/grafana/provisioning/datasources/datasources.yml")
    "grafana/provisioning/dashboards/dashboards.yml"   = file("${path.module}/../../observability/grafana/provisioning/dashboards/dashboards.yml")
    "grafana/provisioning/alerting/rules.yml"          = file("${path.module}/../../observability/grafana/provisioning/alerting/rules.yml")
    "grafana/dashboards/queue-and-workflows.json"      = file("${path.module}/../../observability/grafana/dashboards/queue-and-workflows.json")
    "grafana/dashboards/runner-fleet.json"             = file("${path.module}/../../observability/grafana/dashboards/runner-fleet.json")
    "grafana/dashboards/service-overview.json"         = file("${path.module}/../../observability/grafana/dashboards/service-overview.json")
  }
  observability_bundle = base64gzip(jsonencode(local.observability_files))
}

# Login password for the Grafana admin user. Read it from Secret Manager, not from the workflow log.
resource "random_password" "grafana" {
  count   = local.observability_enabled ? 1 : 0
  length  = 24
  special = false
}

resource "google_secret_manager_secret" "grafana" {
  count     = local.observability_enabled ? 1 : 0
  secret_id = "surface-grafana-admin"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "grafana" {
  count       = local.observability_enabled ? 1 : 0
  secret      = google_secret_manager_secret.grafana[0].id
  secret_data = random_password.grafana[0].result
}

# Fixed address so Cloud Run can export OTLP before this instance exists.
resource "google_compute_address" "observability" {
  count        = local.observability_enabled ? 1 : 0
  name         = "surface-observability"
  address_type = "INTERNAL"
  address      = "10.10.0.10"
  subnetwork   = google_compute_subnetwork.main[0].id
  region       = var.region
}

# Grafana UI. The collector ports are not opened here.
resource "google_compute_firewall" "observability_grafana" {
  count         = local.observability_enabled ? 1 : 0
  name          = "surface-observability-grafana"
  network       = google_compute_network.main[0].name
  direction     = "INGRESS"
  source_ranges = ["0.0.0.0/0"]
  target_tags   = ["surface-observability"]

  allow {
    protocol = "tcp"
    ports    = ["3001"]
  }
}

# OTLP from Cloud Run. The connector uses 10.8.0.0/28; the VM lives on 10.10.0.0/20.
resource "google_compute_firewall" "observability_otlp" {
  count     = local.observability_enabled ? 1 : 0
  name      = "surface-observability-otlp"
  network   = google_compute_network.main[0].name
  direction = "INGRESS"
  source_ranges = [
    "10.8.0.0/28",
    "10.10.0.0/20",
  ]
  target_tags = ["surface-observability"]

  allow {
    protocol = "tcp"
    ports    = ["4317", "4318"]
  }
}

# One always-on machine for the whole observability Compose project.
resource "google_compute_instance" "observability" {
  count        = local.observability_enabled ? 1 : 0
  name         = "surface-observability"
  machine_type = "e2-medium"
  zone         = "${var.region}-b"
  tags         = ["surface-observability"]

  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
      size  = 30
      type  = "pd-balanced"
    }
  }

  network_interface {
    subnetwork = google_compute_subnetwork.main[0].id
    network_ip = google_compute_address.observability[0].address
    access_config {}
  }

  metadata = {
    obs-bundle             = local.observability_bundle
    grafana-admin-password = random_password.grafana[0].result
  }

  metadata_startup_script = file("${path.module}/observability-startup.sh")

  scheduling {
    automatic_restart   = true
    on_host_maintenance = "MIGRATE"
  }

  depends_on = [
    google_project_service.apis,
    google_compute_firewall.observability_grafana,
    google_compute_firewall.observability_otlp,
  ]
}
