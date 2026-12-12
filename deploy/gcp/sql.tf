# Postgres source of truth for the API (workflows, users, runs). Same role as deploy/datastores locally.

# Random DB password; only referenced inside the DATABASE_URL secret, not passed as plain env on Run.
resource "random_password" "db" {
  count   = var.enabled ? 1 : 0
  length  = 24
  special = false
}

# Small single-zone instance (defense / demo); main ongoing cost after Redis.
resource "google_sql_database_instance" "main" {
  count               = var.enabled ? 1 : 0
  name                = "surface-pg"
  region              = var.region
  database_version    = "POSTGRES_16"
  deletion_protection = false

  settings {
    edition           = "ENTERPRISE"
    tier              = "db-f1-micro"
    availability_type = "ZONAL"
    disk_size         = 10
    disk_type         = "PD_SSD"

    ip_configuration {
      ipv4_enabled = true
    }
  }

  timeouts {
    create = "40m"
    delete = "40m"
  }

  depends_on = [google_project_service.apis]
}

# Application database name matches local Compose / Prisma.
resource "google_sql_database" "app" {
  count    = var.enabled ? 1 : 0
  name     = "surface_volume"
  instance = google_sql_database_instance.main[0].name
}

resource "google_sql_user" "app" {
  count    = var.enabled ? 1 : 0
  name     = "surface"
  instance = google_sql_database_instance.main[0].name
  password = random_password.db[0].result
}