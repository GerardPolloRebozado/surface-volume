-- CreateEnum
CREATE TYPE "CustomConnectorStatus" AS ENUM ('active', 'disabled');

-- CreateTable
CREATE TABLE "custom_connectors" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "active_version_id" UUID,
    "status" "CustomConnectorStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "custom_connectors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_connector_versions" (
    "id" UUID NOT NULL,
    "connector_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "schema_version" INTEGER NOT NULL DEFAULT 1,
    "spec" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_connector_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "custom_connectors_active_version_id_key" ON "custom_connectors"("active_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "custom_connectors_owner_id_slug_key" ON "custom_connectors"("owner_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "custom_connector_versions_connector_id_version_key" ON "custom_connector_versions"("connector_id", "version");

-- AddForeignKey
ALTER TABLE "custom_connectors" ADD CONSTRAINT "custom_connectors_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_connectors" ADD CONSTRAINT "custom_connectors_active_version_id_fkey" FOREIGN KEY ("active_version_id") REFERENCES "custom_connector_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_connector_versions" ADD CONSTRAINT "custom_connector_versions_connector_id_fkey" FOREIGN KEY ("connector_id") REFERENCES "custom_connectors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
