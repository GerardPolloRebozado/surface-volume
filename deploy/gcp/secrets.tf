# Runtime secrets: copied from CI into Secret Manager, mounted into Cloud Run as env (not in images).
# DATABASE_URL is generated here so the DB password never appears in a Terraform output.

resource "google_secret_manager_secret" "jwt" {
  count     = var.enabled ? 1 : 0
  secret_id = "surface-jwt-secret"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret" "internal" {
  count     = var.enabled ? 1 : 0
  secret_id = "surface-internal-token"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret" "connection" {
  count     = var.enabled ? 1 : 0
  secret_id = "surface-connection-key"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret" "database" {
  count     = var.enabled ? 1 : 0
  secret_id = "surface-database-url"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "jwt" {
  count       = var.enabled ? 1 : 0
  secret      = google_secret_manager_secret.jwt[0].id
  secret_data = var.jwt_secret
}

resource "google_secret_manager_secret_version" "internal" {
  count       = var.enabled ? 1 : 0
  secret      = google_secret_manager_secret.internal[0].id
  secret_data = var.internal_service_token
}

resource "google_secret_manager_secret_version" "connection" {
  count       = var.enabled ? 1 : 0
  secret      = google_secret_manager_secret.connection[0].id
  secret_data = var.connection_key
}

# Unix-socket style URL for the Cloud SQL volume mount on the backend container.
resource "google_secret_manager_secret_version" "database" {
  count  = var.enabled ? 1 : 0
  secret = google_secret_manager_secret.database[0].id
  secret_data = format(
    "postgresql://surface:%s@localhost/surface_volume?host=/cloudsql/%s&schema=public",
    random_password.db[0].result,
    google_sql_database_instance.main[0].connection_name,
  )
}

# Allow the Run service account to read each secret at runtime.
resource "google_secret_manager_secret_iam_member" "jwt" {
  count     = var.enabled ? 1 : 0
  secret_id = google_secret_manager_secret.jwt[0].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.run[0].email}"
}

resource "google_secret_manager_secret_iam_member" "internal" {
  count     = var.enabled ? 1 : 0
  secret_id = google_secret_manager_secret.internal[0].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.run[0].email}"
}

resource "google_secret_manager_secret_iam_member" "connection" {
  count     = var.enabled ? 1 : 0
  secret_id = google_secret_manager_secret.connection[0].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.run[0].email}"
}

resource "google_secret_manager_secret_iam_member" "database" {
  count     = var.enabled ? 1 : 0
  secret_id = google_secret_manager_secret.database[0].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.run[0].email}"
}