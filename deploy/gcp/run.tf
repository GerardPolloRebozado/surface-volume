# Cloud Run services: pull GHCR images only. Probes match deploy smoke checks (/health, /api/health).

locals {
  otel_env = local.observability_enabled ? {
    OTEL_TRACES_EXPORTER        = "otlp"
    OTEL_METRICS_EXPORTER       = "otlp"
    OTEL_LOGS_EXPORTER          = "otlp"
    OTEL_EXPORTER_OTLP_ENDPOINT = local.otel_collector_endpoint
    OTEL_EXPORTER_OTLP_PROTOCOL = "http/protobuf"
    } : {
    OTEL_TRACES_EXPORTER  = "none"
    OTEL_METRICS_EXPORTER = "none"
    OTEL_LOGS_EXPORTER    = "none"
  }
}

# NestJS API: Postgres via Cloud SQL volume, Redis via VPC, secrets from Secret Manager. Scales to zero.
resource "google_cloud_run_v2_service" "backend" {
  count               = var.enabled ? 1 : 0
  name                = "surface-backend"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = false

  scaling {
    min_instance_count = 0
  }

  template {
    scaling {
      max_instance_count = 2
    }

    service_account = google_service_account.run[0].email

    vpc_access {
      connector = google_vpc_access_connector.main[0].id
      egress    = "PRIVATE_RANGES_ONLY"
    }

    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.main[0].connection_name]
      }
    }

    containers {
      image = local.backend_image

      ports {
        container_port = 8080
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle          = true
        startup_cpu_boost = true
      }

      dynamic "env" {
        for_each = local.otel_env
        content {
          name  = env.key
          value = env.value
        }
      }

      env {
        name  = "OTEL_SERVICE_NAME"
        value = "backend"
      }
      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "WEB_URL"
        value = local.web_url
      }
      env {
        name  = "APP_URL"
        value = local.backend_url
      }
      env {
        name  = "REDIS_HOST"
        value = google_redis_instance.main[0].host
      }
      env {
        name  = "REDIS_PORT"
        value = tostring(google_redis_instance.main[0].port)
      }
      env {
        name = "DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = "surface-database-url"
            version = "latest"
          }
        }
      }
      env {
        name = "JWT_SECRET"
        value_source {
          secret_key_ref {
            secret  = "surface-jwt-secret"
            version = "latest"
          }
        }
      }
      env {
        name = "INTERNAL_SERVICE_TOKEN"
        value_source {
          secret_key_ref {
            secret  = "surface-internal-token"
            version = "latest"
          }
        }
      }
      env {
        name = "CONNECTION_KEY"
        value_source {
          secret_key_ref {
            secret  = "surface-connection-key"
            version = "latest"
          }
        }
      }

      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }

      startup_probe {
        http_get {
          path = "/health"
          port = 8080
        }
        initial_delay_seconds = 5
        period_seconds        = 10
        failure_threshold     = 30
        timeout_seconds       = 5
      }

      liveness_probe {
        http_get {
          path = "/health"
          port = 8080
        }
        period_seconds = 30
      }
    }
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  depends_on = [
    google_secret_manager_secret_iam_member.jwt,
    google_secret_manager_secret_iam_member.internal,
    google_secret_manager_secret_iam_member.connection,
    google_secret_manager_secret_iam_member.database,
    google_secret_manager_secret_version.jwt,
    google_secret_manager_secret_version.internal,
    google_secret_manager_secret_version.connection,
    google_secret_manager_secret_version.database,
    google_sql_user.app,
    google_sql_database.app,
    google_project_iam_member.sql,
    google_project_iam_member.vpc_robot,
  ]
}

# Astro SSR web: calls backend at its public Run URL; no database. Scales to zero.
resource "google_cloud_run_v2_service" "web" {
  count               = var.enabled ? 1 : 0
  name                = "surface-web"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = false

  scaling {
    min_instance_count = 0
  }

  template {
    scaling {
      max_instance_count = 2
    }

    service_account = google_service_account.run[0].email

    dynamic "vpc_access" {
      for_each = local.observability_enabled ? [1] : []
      content {
        connector = google_vpc_access_connector.main[0].id
        egress    = "PRIVATE_RANGES_ONLY"
      }
    }

    containers {
      image = local.web_image

      ports {
        container_port = 4321
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle = true
      }

      dynamic "env" {
        for_each = local.otel_env
        content {
          name  = env.key
          value = env.value
        }
      }

      env {
        name  = "OTEL_SERVICE_NAME"
        value = "web"
      }
      env {
        name  = "BACKEND_URL"
        value = local.backend_url
      }
      env {
        name  = "PUBLIC_BACKEND_URL"
        value = local.backend_url
      }

      startup_probe {
        http_get {
          path = "/api/health"
          port = 4321
        }
        initial_delay_seconds = 5
        period_seconds        = 10
        failure_threshold     = 18
        timeout_seconds       = 5
      }
    }
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  depends_on = [google_cloud_run_v2_service.backend]
}

# Rust BullMQ worker: always-on (cpu_idle false), Redis + internal API. Not public.
# Cloud Run requires a listening port; the sidecar must be GHCR (same registry as the runner).
resource "google_cloud_run_v2_service" "runner" {
  count               = var.enabled ? 1 : 0
  name                = "surface-runner"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_INTERNAL_ONLY"
  deletion_protection = false

  scaling {
    min_instance_count = 1
  }

  template {
    scaling {
      max_instance_count = 1
    }

    service_account = google_service_account.run[0].email

    vpc_access {
      connector = google_vpc_access_connector.main[0].id
      egress    = "PRIVATE_RANGES_ONLY"
    }

    containers {
      name  = "runner"
      image = local.runner_image

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle = false
      }

      dynamic "env" {
        for_each = local.otel_env
        content {
          name  = env.key
          value = env.value
        }
      }

      env {
        name  = "OTEL_SERVICE_NAME"
        value = "runner"
      }
      env {
        name  = "REDIS_URL"
        value = "redis://${google_redis_instance.main[0].host}:${google_redis_instance.main[0].port}"
      }
      env {
        name  = "API_BASE_URL"
        value = local.backend_url
      }
      env {
        name  = "RUST_LOG"
        value = "info"
      }
      env {
        name = "INTERNAL_SERVICE_TOKEN"
        value_source {
          secret_key_ref {
            secret  = "surface-internal-token"
            version = "latest"
          }
        }
      }
    }

    containers {
      name  = "port"
      image = local.backend_image
      command = [
        "node",
        "-e",
        "require('http').createServer((_,s)=>{s.writeHead(200);s.end('ok')}).listen(process.env.PORT||8080)",
      ]
      ports {
        container_port = 8080
      }
      resources {
        limits = {
          cpu    = "1"
          memory = "128Mi"
        }
      }
    }
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  depends_on = [
    google_secret_manager_secret_iam_member.internal,
    google_secret_manager_secret_version.internal,
    google_project_iam_member.vpc_robot,
    google_cloud_run_v2_service.backend,
  ]
}

# Anonymous HTTPS access to the API (defense demo). Same idea as localhost:8080 in Compose.
resource "google_cloud_run_v2_service_iam_member" "backend_public" {
  count    = var.enabled ? 1 : 0
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.backend[0].name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_service_iam_member" "web_public" {
  count    = var.enabled ? 1 : 0
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.web[0].name
  role     = "roles/run.invoker"
  member   = "allUsers"
}