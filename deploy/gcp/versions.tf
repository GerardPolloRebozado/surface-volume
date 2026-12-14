# Core Terraform setup for the hosted Surface Volume stack (SYS-RELEASE).
# State lives in GCS (bucket name passed at init); it is NOT destroyed when enabled=false.

terraform {
  required_version = ">= 1.6.0"

  # Remote state: CI runs `terraform init -backend-config=bucket=...`
  backend "gcs" {}

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}