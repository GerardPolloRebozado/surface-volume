import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  AiCacheStore,
  AiCallRecord,
  AiUsageStore,
  AiUsageToday,
  CachedAiResponse,
} from '../apps/ai/ai.runtime';

@Injectable()
export class PrismaAiCacheStore implements AiCacheStore {
  constructor(private readonly prisma: PrismaService) {}

  async get(
    userId: string,
    key: string,
    now: Date,
  ): Promise<CachedAiResponse | undefined> {
    const row = await this.prisma.aiResponseCache.findUnique({
      where: { userId_cacheKey: { userId, cacheKey: key } },
    });
    if (!row || row.expiresAt.getTime() <= now.getTime()) return undefined;
    return {
      output: row.outputs as Record<string, unknown>,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
    };
  }

  async put(
    userId: string,
    key: string,
    value: CachedAiResponse,
    expiresAt: Date,
  ): Promise<void> {
    const data = {
      outputs: value.output as Prisma.InputJsonValue,
      inputTokens: value.inputTokens,
      outputTokens: value.outputTokens,
      expiresAt,
    };
    await this.prisma.aiResponseCache.upsert({
      where: { userId_cacheKey: { userId, cacheKey: key } },
      create: { userId, cacheKey: key, ...data },
      update: { ...data, createdAt: new Date() },
    });
  }
}

const DAY_MS = 86_400_000;

@Injectable()
export class PrismaAiUsageStore implements AiUsageStore {
  constructor(private readonly prisma: PrismaService) {}

  async today(userId: string, day: Date): Promise<AiUsageToday> {
    const totals = await this.prisma.aiInvocation.aggregate({
      where: {
        createdAt: { gte: day, lt: new Date(day.getTime() + DAY_MS) },
        step: { run: { userId } },
      },
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true },
    });
    return {
      calls: totals._count._all,
      tokens: (totals._sum.inputTokens ?? 0) + (totals._sum.outputTokens ?? 0),
    };
  }

  async record(call: AiCallRecord): Promise<void> {
    if (!call.runId || !call.nodeId) return;
    const step = await this.prisma.runStep.findFirst({
      where: { runId: call.runId, nodeId: call.nodeId, status: 'running' },
      orderBy: { seq: 'desc' },
      select: { id: true },
    });
    if (!step) return;
    await this.prisma.aiInvocation.create({
      data: {
        stepId: step.id,
        model: call.request.model,
        inputTokens: call.inputTokens,
        outputTokens: call.outputTokens,
        latencyMs: call.latencyMs,
        request: call.request as unknown as Prisma.InputJsonValue,
        response: (call.output ?? {
          error: call.error,
        }) as Prisma.InputJsonValue,
        guardVerdict: (call.guardVerdict ?? undefined) as
          Prisma.InputJsonValue | undefined,
      },
    });
  }
}
