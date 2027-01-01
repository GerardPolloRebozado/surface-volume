-- DropTables
DROP TABLE IF EXISTS "eval_results" CASCADE;
DROP TABLE IF EXISTS "eval_cases" CASCADE;
DROP TABLE IF EXISTS "eval_runs" CASCADE;
DROP TABLE IF EXISTS "eval_datasets" CASCADE;
DROP TABLE IF EXISTS "prompt_versions" CASCADE;
DROP TABLE IF EXISTS "prompts" CASCADE;
DROP TABLE IF EXISTS "notifications" CASCADE;
DROP TABLE IF EXISTS "push_devices" CASCADE;
DROP TABLE IF EXISTS "mfa_recovery_codes" CASCADE;
DROP TABLE IF EXISTS "mfa_factors" CASCADE;

-- AlterTable
ALTER TABLE "ai_invocations" DROP COLUMN IF EXISTS "prompt_version_id";

-- DropEnums
DROP TYPE IF EXISTS "MfaFactorType";
DROP TYPE IF EXISTS "DevicePlatform";
DROP TYPE IF EXISTS "NotificationChannel";
DROP TYPE IF EXISTS "NotificationKind";

-- DropFunctions
DROP FUNCTION IF EXISTS "delete_expired_mfa_recovery_codes"();
