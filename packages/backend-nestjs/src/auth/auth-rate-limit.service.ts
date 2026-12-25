import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export const DEFAULT_AUTH_LIMIT = 10;
export const DEFAULT_AUTH_WINDOW_SEC = 900;

export class AuthRateLimitError extends Error {
  constructor(
    readonly retryAfterSec: number,
    readonly limit: number,
  ) {
    super('Too many authentication attempts');
    this.name = 'AuthRateLimitError';
  }
}

export type AuthAttemptKind = 'sign_up' | 'sign_in';

function setting(raw: string | undefined, fallback: number): number {
  const value = raw === undefined ? NaN : Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function labelled(kind: AuthAttemptKind, identifier: string): string {
  return `${kind}:${identifier.trim().toLowerCase()}`;
}

@Injectable()
export class AuthRateLimitService {
  constructor(private readonly prisma: PrismaService) {}

  settings(): { limit: number; windowSec: number } {
    return {
      limit: setting(process.env.AUTH_RATE_LIMIT, DEFAULT_AUTH_LIMIT),
      windowSec: setting(
        process.env.AUTH_RATE_WINDOW_SEC,
        DEFAULT_AUTH_WINDOW_SEC,
      ),
    };
  }

  async check(
    kind: AuthAttemptKind,
    identifier: string,
    ip?: string,
  ): Promise<void> {
    const { limit, windowSec } = this.settings();
    const label = labelled(kind, identifier);
    const since = new Date(Date.now() - windowSec * 1000);
    const failures = await this.prisma.loginAttempt.count({
      where: { identifier: label, success: false, createdAt: { gte: since } },
    });
    if (failures < limit) return;

    await this.prisma.auditLog.create({
      data: {
        actorType: 'system',
        action: 'auth.rate_limited',
        targetType: 'auth',
        targetId: label,
        ip: ip ?? null,
        metadata: { kind, windowSec, limit },
      },
    });
    throw new AuthRateLimitError(windowSec, limit);
  }

  async record(
    kind: AuthAttemptKind,
    identifier: string,
    success: boolean,
    ip?: string,
    reason?: string,
  ): Promise<void> {
    await this.prisma.loginAttempt.create({
      data: {
        identifier: labelled(kind, identifier),
        success,
        ip: ip ?? null,
        reason: reason ?? null,
      },
    });
  }

  async prune(): Promise<number> {
    const { windowSec } = this.settings();
    const cutoff = new Date(Date.now() - windowSec * 24 * 1000);
    const result = await this.prisma.loginAttempt.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return result.count;
  }
}
