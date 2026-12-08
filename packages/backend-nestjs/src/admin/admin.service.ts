import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { Mailer } from '@nestjs/mail';
import { PrismaService } from '../prisma/prisma.service';
import { SuspensionMail } from './suspension.mail';
import { AuditService } from '../audit/audit.service';
import { redact } from '../telemetry/redaction';
import { apps } from '../apps/index';
import { bootstrapAdminEmail } from './bootstrap-admin';
import {
  ActorType,
  Prisma,
  User,
  UserRole,
  UserStatus,
} from '../generated/prisma/client';

export interface AdminActor {
  id: string;
}

const DEFAULT_USER_PAGE = 25;
const MAX_USER_PAGE = 100;
const MAX_OFFSET = 1_000_000;
const MAX_SEARCH_LENGTH = 200;

export interface UserListQuery {
  q?: string;
  status?: string;
  role?: string;
  limit?: string;
  offset?: string;
}

export interface AdminUserProfile {
  id: string;
  email: string;
  username: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
}

export function toAdminUser(user: User): AdminUserProfile {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
  };
}

export interface AdminUserRow {
  id: string;
  email: string;
  username: string | null;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  createdAt: Date;
  workflowCount: number;
  connectionCount: number;
}

export interface AdminUserPage {
  items: AdminUserRow[];
  total: number;
  limit: number;
  offset: number;
}

const LAST_ADMIN_MESSAGE = 'Cannot remove the last active administrator';
const INSPECTION_RUN_LIMIT = 20;

export interface UserInspection {
  user: {
    id: string;
    email: string;
    username: string | null;
    role: UserRole;
    status: UserStatus;
    createdAt: Date;
    suspendedAt: Date | null;
    suspensionReason: string | null;
  };
  workflows: {
    id: string;
    name: string;
    status: string;
    statusReason: string | null;
    lastRunAt: Date | null;
    trigger: {
      appId: string;
      triggerKey: string;
      enabled: boolean;
      lastError: string | null;
    } | null;
    graph: GraphNodeView[];
  }[];
  connections: {
    id: string;
    appId: string;
    displayName: string;
    status: string;
    lastError: string | null;
    disabledByAdminAt: Date | null;
  }[];
  runs: {
    id: string;
    workflowId: string;
    status: string;
    errorKind: string | null;
    errorMessage: string | null;
    queuedAt: Date;
    startedAt: Date | null;
    finishedAt: Date | null;
    steps: {
      id: string;
      nodeId: string;
      nodeType: string;
      status: string;
      errorKind: string | null;
      errorMessage: string | null;
      startedAt: Date | null;
      finishedAt: Date | null;
    }[];
  }[];
}

export interface GraphNodeView {
  id: string;
  type: string;
  appId?: string;
  key?: string;
}

const MAX_REASON_LENGTH = 500;

export function suspensionReason(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text.length === 0) {
    throw new BadRequestException('A reason is required to suspend an account');
  }
  if (text.length > MAX_REASON_LENGTH) {
    throw new BadRequestException(
      `The reason must be at most ${MAX_REASON_LENGTH} characters`,
    );
  }
  return text;
}

function parseBounded(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
  name: string,
): number {
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new BadRequestException(
      `${name} must be an integer from ${min} to ${max}`,
    );
  }
  return value;
}

function searchWhere(raw: string | undefined): Prisma.UserWhereInput {
  const term = raw?.trim().slice(0, MAX_SEARCH_LENGTH);
  if (!term) return {};
  const pattern = term.replace(/[\\%_]/g, (char) => `\\${char}`);
  return {
    OR: [
      { email: { contains: pattern, mode: 'insensitive' } },
      { username: { contains: pattern, mode: 'insensitive' } },
    ],
  };
}

function statusWhere(raw: string | undefined): Prisma.UserWhereInput {
  if (!raw) return {};
  if (!(Object.values(UserStatus) as string[]).includes(raw)) {
    throw new BadRequestException('Unknown status');
  }
  return { status: raw as UserStatus };
}

function roleWhere(raw: string | undefined): Prisma.UserWhereInput {
  if (!raw) return {};
  if (!(Object.values(UserRole) as string[]).includes(raw)) {
    throw new BadRequestException('Unknown role');
  }
  return { role: raw as UserRole };
}

function redactMessage(message: string | null): string | null {
  if (message === null) {
    return null;
  }
  return redact(message) as string;
}

function graphOf(definition: unknown): GraphNodeView[] {
  if (!definition || typeof definition !== 'object') {
    return [];
  }
  const nodes = (definition as { nodes?: unknown }).nodes;
  if (!Array.isArray(nodes)) {
    return [];
  }
  return nodes.flatMap((node): GraphNodeView[] => {
    if (!node || typeof node !== 'object') {
      return [];
    }
    const record = node as Record<string, unknown>;
    if (typeof record.id !== 'string' || typeof record.type !== 'string') {
      return [];
    }
    return [
      {
        id: record.id,
        type: record.type,
        appId: typeof record.appId === 'string' ? record.appId : undefined,
        key:
          typeof record.triggerKey === 'string'
            ? record.triggerKey
            : typeof record.actionKey === 'string'
              ? record.actionKey
              : undefined,
      },
    ];
  });
}

@Injectable()
export class AdminService implements OnModuleInit {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mailer: Mailer,
  ) {}

  async onModuleInit(): Promise<void> {
    const email = bootstrapAdminEmail();
    if (!email) {
      return;
    }
    await this.prisma.$transaction(async (tx) => {
      const promoted = await tx.user.updateMany({
        where: {
          email: { equals: email, mode: 'insensitive' },
          emailVerifiedAt: { not: null },
          role: UserRole.user,
        },
        data: { role: UserRole.admin },
      });
      if (promoted.count > 0) {
        await this.audit.record(
          {
            actorId: null,
            actorType: ActorType.system,
            action: 'admin.user.bootstrap',
            targetType: 'user',
            targetId: email,
            metadata: { via: 'ADMIN_EMAIL' },
          },
          tx,
        );
      }
    });
  }

  async suspendUser(
    actor: AdminActor,
    targetId: string,
    reason: unknown,
  ): Promise<AdminUserProfile & { notified: boolean }> {
    const text = suspensionReason(reason);
    const target = await this.findUserOrThrow(targetId);
    if (target.id === actor.id) {
      throw new ConflictException('You cannot suspend your own account');
    }
    if (target.status === UserStatus.suspended) {
      return { ...toAdminUser(target), notified: false };
    }
    if (target.role === UserRole.admin) {
      await this.assertNotLastAdmin(target.id);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.user.update({
        where: { id: target.id },
        data: {
          status: UserStatus.suspended,
          suspensionReason: text,
          suspendedAt: new Date(),
          tokenVersion: { increment: 1 },
        },
      });
      const paused = await tx.workflowTrigger.updateMany({
        where: { enabled: true, workflow: { userId: target.id } },
        data: { enabled: false, nextRunAt: null, pausedBySuspension: true },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          actorType: ActorType.admin,
          action: 'admin.user.suspend',
          targetType: 'user',
          targetId: target.id,
          metadata: {
            previousStatus: target.status,
            reason: text,
            pausedTriggers: paused.count,
          },
        },
        tx,
      );
      return row;
    });
    const notified = await this.notifySuspension(target.email, text);
    return { ...toAdminUser(updated), notified };
  }

  private async notifySuspension(
    email: string,
    reason: string,
  ): Promise<boolean> {
    try {
      await this.mailer.send(SuspensionMail, { to: email, data: { reason } });
      return true;
    } catch (error) {
      this.logger.warn(
        `Suspension email not delivered: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return false;
    }
  }

  async reactivateUser(
    actor: AdminActor,
    targetId: string,
  ): Promise<AdminUserProfile> {
    const target = await this.findUserOrThrow(targetId);
    if (target.status !== UserStatus.suspended) {
      return toAdminUser(target);
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: target.id },
        data: {
          status: UserStatus.active,
          suspensionReason: null,
          suspendedAt: null,
        },
      });
      const resumed = await tx.workflowTrigger.updateMany({
        where: { pausedBySuspension: true, workflow: { userId: target.id } },
        data: {
          enabled: true,
          pausedBySuspension: false,
          nextRunAt: new Date(),
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          actorType: ActorType.admin,
          action: 'admin.user.reactivate',
          targetType: 'user',
          targetId: target.id,
          metadata: {
            previousStatus: target.status,
            resumedTriggers: resumed.count,
          },
        },
        tx,
      );
      return toAdminUser(updated);
    });
  }

  async setUserRole(
    actor: AdminActor,
    targetId: string,
    role: UserRole,
  ): Promise<AdminUserProfile> {
    const target = await this.findUserOrThrow(targetId);
    if (target.id === actor.id && role === UserRole.user) {
      throw new ConflictException(
        'You cannot remove your own administrator role',
      );
    }
    if (target.role === role) {
      return toAdminUser(target);
    }
    if (target.role === UserRole.admin && role === UserRole.user) {
      await this.assertNotLastAdmin(target.id);
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: target.id },
        data: { role },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          actorType: ActorType.admin,
          action:
            role === UserRole.admin
              ? 'admin.user.promote'
              : 'admin.user.demote',
          targetType: 'user',
          targetId: target.id,
          metadata: { previousRole: target.role, newRole: role },
        },
        tx,
      );
      return toAdminUser(updated);
    });
  }

  async setAppDisabled(
    actor: AdminActor,
    appId: string,
    disabled: boolean,
  ): Promise<{ appId: string; disabled: boolean }> {
    if (!apps.some((app) => app.id === appId)) {
      throw new NotFoundException('Unknown app');
    }
    await this.prisma.$transaction(async (tx) => {
      if (disabled) {
        await tx.disabledApp.upsert({
          where: { appId },
          create: { appId, disabledBy: actor.id },
          update: {},
        });
      } else {
        await tx.disabledApp.deleteMany({ where: { appId } });
      }
      await this.audit.record(
        {
          actorId: actor.id,
          actorType: ActorType.admin,
          action: disabled ? 'admin.app.disable' : 'admin.app.enable',
          targetType: 'app',
          targetId: appId,
          metadata: { disabled },
        },
        tx,
      );
    });
    return { appId, disabled };
  }

  async setConnectionDisabled(
    actor: AdminActor,
    connectionId: string,
    disabled: boolean,
  ): Promise<{ connectionId: string; disabled: boolean }> {
    const connection = await this.prisma.connection.findUnique({
      where: { id: connectionId },
      select: { id: true, disabledByAdminAt: true },
    });
    if (!connection) {
      throw new NotFoundException('Connection not found');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.connection.update({
        where: { id: connection.id },
        data: disabled
          ? { disabledByAdminAt: new Date(), disabledByAdminId: actor.id }
          : { disabledByAdminAt: null, disabledByAdminId: null },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          actorType: ActorType.admin,
          action: disabled
            ? 'admin.connection.disable'
            : 'admin.connection.enable',
          targetType: 'connection',
          targetId: connection.id,
          metadata: { disabled },
        },
        tx,
      );
    });
    return { connectionId: connection.id, disabled };
  }

  async listUsers(query: UserListQuery): Promise<AdminUserPage> {
    const limit = parseBounded(
      query.limit,
      DEFAULT_USER_PAGE,
      1,
      MAX_USER_PAGE,
      'limit',
    );
    const offset = parseBounded(query.offset, 0, 0, MAX_OFFSET, 'offset');
    const where: Prisma.UserWhereInput = {
      AND: [
        searchWhere(query.q),
        statusWhere(query.status),
        roleWhere(query.role),
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
        select: {
          id: true,
          email: true,
          username: true,
          role: true,
          status: true,
          emailVerifiedAt: true,
          createdAt: true,
          _count: { select: { workflows: true, connections: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        email: row.email,
        username: row.username,
        role: row.role,
        status: row.status,
        emailVerified: row.emailVerifiedAt !== null,
        createdAt: row.createdAt,
        workflowCount: row._count.workflows,
        connectionCount: row._count.connections,
      })),
      total,
      limit,
      offset,
    };
  }

  async inspectUser(
    actor: AdminActor,
    targetId: string,
  ): Promise<UserInspection> {
    const target = await this.findUserOrThrow(targetId);
    const [workflows, connections, runs] = await Promise.all([
      this.prisma.workflow.findMany({
        where: { userId: target.id },
        orderBy: { updatedAt: 'desc' },
        include: {
          activeVersion: { select: { definition: true } },
          trigger: true,
        },
      }),
      this.prisma.connection.findMany({
        where: { userId: target.id },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          appId: true,
          displayName: true,
          status: true,
          lastError: true,
          disabledByAdminAt: true,
        },
      }),
      this.prisma.workflowRun.findMany({
        where: { userId: target.id },
        orderBy: { queuedAt: 'desc' },
        take: INSPECTION_RUN_LIMIT,
        select: {
          id: true,
          workflowId: true,
          status: true,
          errorKind: true,
          errorMessage: true,
          queuedAt: true,
          startedAt: true,
          finishedAt: true,
          steps: {
            orderBy: { seq: 'asc' },
            select: {
              id: true,
              nodeId: true,
              nodeType: true,
              status: true,
              errorKind: true,
              errorMessage: true,
              startedAt: true,
              finishedAt: true,
            },
          },
        },
      }),
    ]);
    await this.audit.record({
      actorId: actor.id,
      actorType: ActorType.admin,
      action: 'admin.user.inspect',
      targetType: 'user',
      targetId: target.id,
      metadata: {},
    });
    return {
      user: {
        id: target.id,
        email: target.email,
        username: target.username,
        role: target.role,
        status: target.status,
        createdAt: target.createdAt,
        suspendedAt: target.suspendedAt,
        suspensionReason: target.suspensionReason,
      },
      workflows: workflows.map((workflow) => ({
        id: workflow.id,
        name: workflow.name,
        status: workflow.status,
        statusReason: workflow.statusReason,
        lastRunAt: workflow.lastRunAt,
        trigger: workflow.trigger
          ? {
              appId: workflow.trigger.appId,
              triggerKey: workflow.trigger.triggerKey,
              enabled: workflow.trigger.enabled,
              lastError: workflow.trigger.lastError,
            }
          : null,
        graph: graphOf(workflow.activeVersion?.definition),
      })),
      connections,
      runs: runs.map((run) => ({
        id: run.id,
        workflowId: run.workflowId,
        status: run.status,
        errorKind: run.errorKind,
        errorMessage: redactMessage(run.errorMessage),
        queuedAt: run.queuedAt,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        steps: run.steps.map((step) => ({
          ...step,
          errorMessage: redactMessage(step.errorMessage),
        })),
      })),
    };
  }

  private async findUserOrThrow(id: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  private async assertNotLastAdmin(userId: string): Promise<void> {
    const otherActiveAdmins = await this.prisma.user.count({
      where: {
        role: UserRole.admin,
        status: UserStatus.active,
        id: { not: userId },
      },
    });
    if (otherActiveAdmins === 0) {
      throw new ConflictException(LAST_ADMIN_MESSAGE);
    }
  }
}
