# Inputs for deploy/gcp. GitHub Actions maps secrets and vars here (see deploy.yml).

variable "enabled" {
  description = "Create the paid stack. False destroys Cloud Run, Cloud SQL, Memorystore and the VPC connector."
  type        = bool
  default     = false
}

variable "project_id" {
  type    = string
  default = "area-516218"
}

variable "region" {
  type    = string
  default = "europe-west1"
}

# Which GHCR tag to run. Images are built in MAGIC ACTION; this module only pulls them.
variable "image_tag" {
  description = "Existing GHCR tag. Terraform never builds an image."
  type        = string
  default     = "production"
}

variable "image_prefix" {
  type    = string
  default = "ghcr.io/gerardpollorebozado/surface-volume"
}

# Injected from GitHub secrets at apply time; stored in Secret Manager, not in tfstate plaintext if marked sensitive.
variable "jwt_secret" {
  type      = string
  sensitive = true
  default   = ""
}

variable "internal_service_token" {
  type      = string
  sensitive = true
  default   = ""
}

variable "connection_key" {
  type      = string
  sensitive = true
  default   = ""
}