-- CreateEnum
CREATE TYPE "DeadLetterStatus" AS ENUM ('dead', 'replaying', 'replayed');

-- AlterTable
ALTER TABLE "run_steps" ADD COLUMN     "effect_keys" JSONB,
ADD COLUMN     "idempotency_scope" TEXT,
ADD COLUMN     "next_attempt_at" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "dead_letters" (
    "id" UUID NOT NULL,
    "step_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "node_id" TEXT NOT NULL,
    "generation" INTEGER NOT NULL DEFAULT 1,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error_kind" "ErrorKind",
    "error_message" TEXT,
    "inputs" JSONB,
    "status" "DeadLetterStatus" NOT NULL DEFAULT 'dead',
    "replay_run_id" UUID,
    "dead_lettered_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replayed_at" TIMESTAMPTZ,

    CONSTRAINT "dead_letters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "effect_receipts" (
    "id" UUID NOT NULL,
    "step_id" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "call_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "outputs" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "effect_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dead_letters_user_id_dead_lettered_at_idx" ON "dead_letters"("user_id", "dead_lettered_at" DESC);

-- CreateIndex
CREATE INDEX "dead_letters_workflow_id_status_idx" ON "dead_letters"("workflow_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "dead_letters_step_id_generation_key" ON "dead_letters"("step_id", "generation");

-- CreateIndex
CREATE INDEX "effect_receipts_key_idx" ON "effect_receipts"("key");

-- CreateIndex
CREATE INDEX "effect_receipts_step_id_idx" ON "effect_receipts"("step_id");

-- CreateIndex
CREATE UNIQUE INDEX "effect_receipts_scope_call_id_key" ON "effect_receipts"("scope", "call_id");

-- CreateIndex
CREATE INDEX "run_steps_status_next_attempt_at_idx" ON "run_steps"("status", "next_attempt_at");

-- AddForeignKey
ALTER TABLE "dead_letters" ADD CONSTRAINT "dead_letters_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "run_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dead_letters" ADD CONSTRAINT "dead_letters_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "workflow_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dead_letters" ADD CONSTRAINT "dead_letters_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dead_letters" ADD CONSTRAINT "dead_letters_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "effect_receipts" ADD CONSTRAINT "effect_receipts_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "run_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;
