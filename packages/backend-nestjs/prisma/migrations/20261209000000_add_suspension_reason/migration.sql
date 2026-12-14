-- AlterTable
ALTER TABLE "users" ADD COLUMN "suspended_at" TIMESTAMPTZ,
ADD COLUMN "suspension_reason" TEXT;
