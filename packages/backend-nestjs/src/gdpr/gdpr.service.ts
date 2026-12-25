import { createHmac } from 'node:crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';
import {
  GDPR_EXPORT_VERSION,
  type ErasureResultDto,
  type GdprExportDto,
  type RetentionResultDto,
} from './gdpr.dto';

export const DEFAULT_RUN_RETENTION_DAYS = 90;

const SECRET_KEYS = new Set([
  'credentialId',
  'credentials',
  'secret',
  'accessToken',
  'refreshToken',
  'apiKey',
  'password',
  'token',
  'authorization',
  'webhook',
]);

export function retentionDays(raw?: string): number {
  const parsed = raw === undefined ? NaN : Number(raw);
  return Number.isInteger(parsed) && parsed > 0
    ? parsed
    : DEFAULT_RUN_RETENTION_DAYS;
}

export function redactDefinition(value: unknown): Record<string, unknown> {
  function walk(item: unknown): unknown {
    if (Array.isArray(item)) return item.map(walk);
    if (!item || typeof item !== 'object') return item;
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(item)) {
      if (!SECRET_KEYS.has(key)) out[key] = walk(nested);
    }
    return out;
  }
  return walk(value) as Record<string, unknown>;
}

@Injectable()
export class GdprService {
  private readonly logger = new Logger(GdprService.name);

  constructor(private readonly prisma: PrismaService) {}

  async export(userId: string): Promise<GdprExportDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        locale: true,
        timezone: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');

    const [identities, connections, versions, runs, consents, audit] =
      await Promise.all([
        this.prisma.userIdentity.findMany({
          where: { userId },
          select: {
            provider: true,
            subject: true,
            emailAtLink: true,
            linkedAt: true,
          },
        }),
        this.prisma.connection.findMany({
          where: { userId },
          select: {
            appId: true,
            displayName: true,
            status: true,
            createdAt: true,
          },
        }),
        this.prisma.workflowVersion.findMany({
          where: { workflow: { userId } },
          select: {
            version: true,
            definition: true,
            workflow: { select: { id: true, name: true, status: true } },
          },
        }),
        this.prisma.workflowRun.findMany({
          where: { userId },
          select: {
            id: true,
            workflowId: true,
            status: true,
            errorKind: true,
            queuedAt: true,
            finishedAt: true,
          },
        }),
        this.prisma.consent.findMany({
          where: { userId },
          select: {
            kind: true,
            policyVersion: true,
            grantedAt: true,
            withdrawnAt: true,
          },
        }),
        this.prisma.auditLog.findMany({
          where: { actorId: userId },
          select: { action: true, targetType: true, createdAt: true },
        }),
      ]);

    return {
      schemaVersion: GDPR_EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      user,
      identities,
      connections,
      workflows: versions.map((version) => ({
        id: version.workflow.id,
        name: version.workflow.name,
        status: version.workflow.status,
        version: version.version,
        definition: redactDefinition(version.definition),
      })),
      runs,
      consents,
      audit,
    };
  }

  async erase(userId: string): Promise<ErasureResultDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const key = process.env.CONNECTION_KEY;
    if (!key) throw new Error('CONNECTION_KEY is required for erasure');
    const subjectHash = createHmac('sha256', key)
      .update(user.email.toLowerCase())
      .digest('hex');

    const result = await this.prisma.$transaction(async (tx) => {
      const connections = await tx.connection.count({ where: { userId } });
      const workflows = await tx.workflow.count({ where: { userId } });
      const runs = await tx.workflowRun.count({ where: { userId } });
      await tx.workflowRun.deleteMany({ where: { userId } });
      await tx.workflow.updateMany({
        where: { userId },
        data: { status: 'off', statusReason: 'Account erased' },
      });
      await tx.connection.deleteMany({ where: { userId } });
      await tx.consent.updateMany({
        where: { userId },
        data: { userId: null },
      });
      await tx.dataRequest.updateMany({
        where: { userId },
        data: { userId: null },
      });
      await tx.auditLog.updateMany({
        where: { actorId: userId },
        data: { actorId: null },
      });
      const email = user.email.toLowerCase();
      await tx.loginAttempt.deleteMany({
        where: {
          OR: [
            { userId },
            { identifier: email },
            { identifier: `sign_in:${email}` },
            { identifier: `sign_up:${email}` },
          ],
        },
      });
      await tx.template.updateMany({
        where: { authorId: userId },
        data: { authorId: null, shareToken: null, visibility: 'private' },
      });
      await tx.workflowVersion.updateMany({
        where: { createdById: userId },
        data: { createdById: null },
      });
      await tx.dataRequest.create({
        data: {
          userId,
          subjectHash,
          type: 'erasure',
          status: 'done',
          completedAt: new Date(),
          scope: { reason: 'user request' },
        },
      });
      await tx.auditLog.create({
        data: {
          actorType: 'system',
          action: 'gdpr.erasure',
          targetType: 'user',
          targetId: userId,
          metadata: { subjectHash, connections, workflows },
        },
      });
      await tx.user.delete({ where: { id: userId } });
      return { connections, workflows, runs };
    });

    return {
      status: 'done',
      subjectHash,
      connectionsDeleted: result.connections,
      workflowsDeleted: result.workflows,
      runsDeleted: result.runs,
    };
  }

  async prune(now: Date = new Date()): Promise<RetentionResultDto> {
    const cutoff = new Date(
      now.getTime() -
        retentionDays(process.env.RUN_RETENTION_DAYS) * 86_400_000,
    );
    const runs = await this.prisma.workflowRun.deleteMany({
      where: { queuedAt: { lt: cutoff } },
    });
    const payloads = await this.prisma.triggerEvent.updateMany({
      where: {
        receivedAt: { lt: cutoff },
        payload: { not: Prisma.JsonNull },
      },
      data: { payload: Prisma.JsonNull },
    });
    return {
      runsDeleted: runs.count,
      payloadsCleared: payloads.count,
      cutoff: cutoff.toISOString(),
    };
  }

  @Cron('0 3 * * *')
  async scheduledPrune(): Promise<void> {
    if (process.env.DISABLE_CRONS === '1') return;
    const result = await this.prune();
    this.logger.log(
      `retention: ${result.runsDeleted} runs deleted, ${result.payloadsCleared} payloads cleared`,
    );
  }
}
