import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { setCustomConnectorLookup } from '../apps';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';
import type { AppDefinition } from '../workflow';
import { compileCustomConnector } from './custom-connector.compiler';
import type {
  CreateCustomConnectorDto,
  CustomConnectorResourceDto,
} from './custom-connector.dto';
import type { CustomConnectorSpec } from './custom-connector.types';
import {
  InvalidCustomConnectorError,
  validateCustomConnectorSpec,
} from './custom-connector.validation';

function parseSpec(raw: unknown): CustomConnectorSpec {
  try {
    return validateCustomConnectorSpec(raw);
  } catch (error) {
    if (error instanceof InvalidCustomConnectorError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function slugConflictOr(error: unknown): unknown {
  return isUniqueViolation(error)
    ? new ConflictException(
        'You already have a custom connector with this slug',
      )
    : error;
}

function appIdOf(id: string): string {
  return `custom_${id}`;
}

@Injectable()
export class CustomConnectorService implements OnModuleInit {
  private cache = new Map<string, AppDefinition>();

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    await this.refresh();
    setCustomConnectorLookup({ get: (appId) => this.lookup(appId) });
  }

  lookup(appId: string): AppDefinition | undefined {
    if (!appId.startsWith('custom_')) return undefined;
    return this.cache.get(appId);
  }

  async owns(userId: string, appId: string): Promise<boolean> {
    if (!appId.startsWith('custom_')) return true;
    const row = await this.prisma.customConnector.findFirst({
      where: {
        id: appId.slice('custom_'.length),
        ownerId: userId,
        status: 'active',
      },
      select: { id: true },
    });
    return Boolean(row);
  }

  async appsForUser(userId: string): Promise<AppDefinition[]> {
    const rows = await this.prisma.customConnector.findMany({
      where: {
        ownerId: userId,
        status: 'active',
        activeVersionId: { not: null },
      },
      include: { activeVersion: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.flatMap((row) =>
      row.activeVersion
        ? [
            compileCustomConnector(
              row.id,
              row.activeVersion.spec as unknown as CustomConnectorSpec,
            ),
          ]
        : [],
    );
  }

  async list(userId: string): Promise<CustomConnectorResourceDto[]> {
    const rows = await this.prisma.customConnector.findMany({
      where: { ownerId: userId },
      include: { activeVersion: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.flatMap((row) =>
      row.activeVersion
        ? [
            {
              id: row.id,
              appId: appIdOf(row.id),
              name: row.name,
              slug: row.slug,
              version: row.activeVersion.version,
              status: row.status,
              spec: row.activeVersion.spec as unknown as CustomConnectorSpec,
            },
          ]
        : [],
    );
  }

  async get(userId: string, id: string): Promise<CustomConnectorResourceDto> {
    const row = await this.own(userId, id);
    if (!row.activeVersion)
      throw new NotFoundException('Custom connector has no active version');
    return {
      id: row.id,
      appId: appIdOf(row.id),
      name: row.name,
      slug: row.slug,
      version: row.activeVersion.version,
      status: row.status,
      spec: row.activeVersion.spec as unknown as CustomConnectorSpec,
    };
  }

  private async insert(
    userId: string,
    slug: string,
    spec: CustomConnectorSpec,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.customConnector.create({
          data: {
            ownerId: userId,
            name: spec.name,
            slug,
            versions: {
              create: {
                version: 1,
                spec: spec as unknown as Prisma.InputJsonValue,
              },
            },
          },
          include: { versions: true },
        });
        const version = row.versions[0];
        return tx.customConnector.update({
          where: { id: row.id },
          data: { activeVersionId: version.id },
          include: { activeVersion: true },
        });
      });
    } catch (error) {
      throw slugConflictOr(error);
    }
  }

  async create(
    userId: string,
    dto: CreateCustomConnectorDto,
  ): Promise<CustomConnectorResourceDto> {
    const spec = parseSpec(dto.spec);
    const created = await this.insert(userId, dto.slug, spec);
    await this.refresh();
    return this.resource(
      created.id,
      created.name,
      created.slug,
      created.status,
      created.activeVersion!.version,
      spec,
    );
  }

  async update(
    userId: string,
    id: string,
    dto: CreateCustomConnectorDto,
  ): Promise<CustomConnectorResourceDto> {
    await this.own(userId, id);
    const spec = parseSpec(dto.spec);
    const aggregate = await this.prisma.customConnectorVersion.aggregate({
      where: { connectorId: id },
      _max: { version: true },
    });
    const next = (aggregate._max.version ?? 0) + 1;
    const version = await this.prisma
      .$transaction(async (tx) => {
        const created = await tx.customConnectorVersion.create({
          data: {
            connectorId: id,
            version: next,
            spec: spec as unknown as Prisma.InputJsonValue,
          },
        });
        return tx.customConnector.update({
          where: { id },
          data: {
            name: spec.name,
            slug: dto.slug,
            activeVersionId: created.id,
            status: 'active',
          },
        });
      })
      .catch((error: unknown) => {
        throw slugConflictOr(error);
      });
    await this.refresh();
    return this.resource(
      id,
      version.name,
      version.slug,
      version.status,
      next,
      spec,
    );
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.own(userId, id);
    const appId = appIdOf(id);
    await this.prisma.$transaction(async (tx) => {
      const connections = await tx.connection.findMany({
        where: { appId },
        select: { id: true },
      });
      const ids = connections.map((connection) => connection.id);
      if (ids.length > 0) {
        const refs = await tx.workflowConnection.findMany({
          where: { connectionId: { in: ids } },
          select: { workflowId: true },
        });
        const workflowIds = [...new Set(refs.map((ref) => ref.workflowId))];
        if (workflowIds.length > 0) {
          await tx.workflow.updateMany({
            where: { id: { in: workflowIds } },
            data: {
              status: 'off',
              statusReason: 'A custom connector was deleted',
            },
          });
          await tx.workflowTrigger.updateMany({
            where: { workflowId: { in: workflowIds } },
            data: { enabled: false, nextRunAt: null },
          });
        }
        await tx.connection.updateMany({
          where: { id: { in: ids } },
          data: {
            status: 'revoked',
            lastError: 'A custom connector was deleted',
          },
        });
      }
      await tx.customConnector.update({
        where: { id },
        data: { status: 'disabled' },
      });
      await tx.auditLog.create({
        data: {
          actorId: userId,
          actorType: 'user',
          action: 'custom_connector.delete',
          targetType: 'custom_connector',
          targetId: id,
        },
      });
    });
    await this.refresh();
  }

  private async refresh(): Promise<void> {
    const rows = await this.prisma.customConnector.findMany({
      where: { status: 'active', activeVersionId: { not: null } },
      include: { activeVersion: true },
    });
    const next = new Map<string, AppDefinition>();
    for (const row of rows) {
      if (!row.activeVersion) continue;
      next.set(
        appIdOf(row.id),
        compileCustomConnector(
          row.id,
          row.activeVersion.spec as unknown as CustomConnectorSpec,
        ),
      );
    }
    this.cache = next;
  }

  private async own(userId: string, id: string) {
    const row = await this.prisma.customConnector.findFirst({
      where: { id, ownerId: userId },
      include: { activeVersion: true },
    });
    if (!row) throw new NotFoundException('Custom connector not found');
    return row;
  }

  private resource(
    id: string,
    name: string,
    slug: string,
    status: string,
    version: number,
    spec: CustomConnectorSpec,
  ): CustomConnectorResourceDto {
    return { id, appId: appIdOf(id), name, slug, status, version, spec };
  }
}
