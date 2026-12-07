-- CreateTable
CREATE TABLE "oidc_providers" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "client_secret" TEXT,
    "scopes" TEXT NOT NULL DEFAULT 'openid profile email',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "oidc_providers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "oidc_providers_issuer_client_id_key" ON "oidc_providers"("issuer", "client_id");

-- CreateIndex
CREATE INDEX "oidc_providers_enabled_idx" ON "oidc_providers"("enabled");
