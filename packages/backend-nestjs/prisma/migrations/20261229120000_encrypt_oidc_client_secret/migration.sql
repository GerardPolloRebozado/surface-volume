-- AlterTable
ALTER TABLE "oidc_providers" ADD COLUMN "client_secret_enc" BYTEA,
ADD COLUMN "client_secret_key_version" INTEGER;

-- Manual: existing plaintext values in client_secret are backfilled by
-- scripts/encrypt-oidc-secrets.ts (pnpm oidc:encrypt-secrets), which encrypts
-- each value with the connection keyring and nulls the plaintext column.
-- A follow-up migration can drop client_secret once every deployment has run it.
