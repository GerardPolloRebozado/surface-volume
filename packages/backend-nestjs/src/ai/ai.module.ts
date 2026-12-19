import { Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { readAiConfig } from '../apps/ai/ai.config';
import { AiRuntime, setAiRuntime } from '../apps/ai/ai.runtime';
import { languageModels } from '../apps/ai/models/model-factory';
import { PromptLibrary } from '../apps/ai/prompt-library';
import { UsersModule } from '../users/users.module';
import { PrismaAiCacheStore, PrismaAiUsageStore } from './ai.stores';

@Module({
  imports: [UsersModule],
  providers: [PrismaAiCacheStore, PrismaAiUsageStore],
})
export class AiModule implements OnModuleInit, OnModuleDestroy {
  constructor(
    private readonly cache: PrismaAiCacheStore,
    private readonly usage: PrismaAiUsageStore,
  ) {}

  onModuleInit(): void {
    const config = readAiConfig({
      AI_PROVIDER: process.env.AI_PROVIDER,
      AI_MODEL: process.env.AI_MODEL,
      ANTHROPIC_BASE_URL: process.env.ANTHROPIC_BASE_URL,
      AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
      INTERNAL_API_TIMEOUT_MS: process.env.INTERNAL_API_TIMEOUT_MS,
      AI_MAX_INPUT_CHARS: process.env.AI_MAX_INPUT_CHARS,
      AI_MAX_OUTPUT_TOKENS: process.env.AI_MAX_OUTPUT_TOKENS,
      AI_DAILY_CALLS_PER_USER: process.env.AI_DAILY_CALLS_PER_USER,
      AI_DAILY_TOKENS_PER_USER: process.env.AI_DAILY_TOKENS_PER_USER,
      AI_CACHE_TTL_SEC: process.env.AI_CACHE_TTL_SEC,
    });
    const prompts = new PromptLibrary(
      process.env.AI_PROMPTS_DIR?.trim() || undefined,
    );
    prompts.checkActive();
    setAiRuntime(
      new AiRuntime(
        config,
        languageModels(config),
        this.cache,
        this.usage,
        prompts,
      ),
    );
  }

  onModuleDestroy(): void {
    setAiRuntime(undefined);
  }
}
