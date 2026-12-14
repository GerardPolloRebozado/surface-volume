-- AlterTable
ALTER TABLE "connections" ADD COLUMN "disabled_by_admin_at" TIMESTAMPTZ,
ADD COLUMN "disabled_by_admin_id" UUID;

-- AlterTable
ALTER TABLE "workflow_triggers" ADD COLUMN "paused_by_suspension" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "disabled_apps" (
    "app_id" TEXT NOT NULL,
    "disabled_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabled_by" UUID,

    CONSTRAINT "disabled_apps_pkey" PRIMARY KEY ("app_id")
);
