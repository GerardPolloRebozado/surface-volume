-- CreateTable
CREATE TABLE "ai_response_cache" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "cache_key" TEXT NOT NULL,
    "outputs" JSONB NOT NULL,
    "input_tokens" INTEGER NOT NULL,
    "output_tokens" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ai_response_cache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_response_cache_expires_at_idx" ON "ai_response_cache"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "ai_response_cache_user_id_cache_key_key" ON "ai_response_cache"("user_id", "cache_key");

-- AddForeignKey
ALTER TABLE "ai_response_cache" ADD CONSTRAINT "ai_response_cache_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "ai_invocations_created_at_idx" ON "ai_invocations"("created_at");
