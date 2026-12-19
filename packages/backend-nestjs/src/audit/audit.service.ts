import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActorType,
  Prisma,
  type PrismaClient,
} from '../generated/prisma/client';

export interface AuditEntry {
  actorId: string | null;
  actorType: ActorType;
  action: string;
  targetType: string;
  targetId: string;
  ip?: string | null;
  metadata?: Prisma.InputJsonObject;
}

export interface AuditRow {
  id: string;
  actorId: string | null;
  actorType: ActorType;
  action: string;
  targetType: string | null;
  targetId: string | null;
  createdAt: Date;
  metadata: unknown;
}

const DEFAULT_PAGE = 50;
const MAX_PAGE = 200;

export type AuditWriter = Pick<PrismaClient, 'auditLog'>;

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: { limit?: string; before?: string }): Promise<AuditRow[]> {
    const parsed = Number.parseInt(query.limit ?? '', 10);
    const take = Number.isFinite(parsed)
      ? Math.min(Math.max(parsed, 1), MAX_PAGE)
      : DEFAULT_PAGE;
    const before = query.before ? BigInt(query.before) : undefined;
    const rows = await this.prisma.auditLog.findMany({
      where: before === undefined ? undefined : { id: { lt: before } },
      orderBy: { id: 'desc' },
      take,
    });
    return rows.map((row) => ({
      id: row.id.toString(),
      actorId: row.actorId,
      actorType: row.actorType,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      createdAt: row.createdAt,
      metadata: row.metadata,
    }));
  }

  record(
    entry: AuditEntry,
    writer: AuditWriter = this.prisma,
  ): Promise<unknown> {
    return writer.auditLog.create({
      data: {
        actorId: entry.actorId,
        actorType: entry.actorType,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        ip: entry.ip ?? null,
        metadata: entry.metadata ?? {},
      },
    });
  }
}
