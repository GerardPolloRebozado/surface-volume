import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import { findApp } from '../apps';
import { Prisma, type Connection } from '../generated/prisma/client.js';
import { toAppCredential } from '../workflow/app-credential';
import { revokeProviderToken } from './oauth-revoke';
import { PrismaService } from '../prisma/prisma.service';
import { CustomConnectorService } from '../custom-connectors/custom-connector.service';
import { ActionError } from '../workflow';
import { assertSafeBaseUrl } from './egress';
import {
  ConnectionCryptoService,
  isCredentialReadError,
} from './connection-crypto.service';
import type {
  ConnectionResourceDto,
  ConnectionTestDto,
  CreateConnectionDto,
} from './connections.dto';

@Injectable()
export class ConnectionsService {
  private readonly logger = new Logger(ConnectionsService.name);
  private refreshing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: ConnectionCryptoService,
    private readonly custom: CustomConnectorService,
  ) {}

  async list(userId: string): Promise<ConnectionResourceDto[]> {
    const rows = await this.prisma.connection.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.resource(row));
  }

  async create(
    userId: string,
    dto: CreateConnectionDto,
  ): Promise<ConnectionResourceDto> {
    const app = findApp(dto.appId);
    if (!app) {
      throw new UnprocessableEntityException(`Unknown app ${dto.appId}`);
    }
    if (!(await this.custom.owns(userId, dto.appId))) {
      throw new UnprocessableEntityException(`Unknown app ${dto.appId}`);
    }

    const credentials = { ...dto.credentials };
    if (typeof credentials.instanceUrl === 'string') {
      try {
        credentials.instanceUrl = assertSafeBaseUrl(credentials.instanceUrl);
      } catch (error) {
        throw new UnprocessableEntityException((error as Error).message);
      }
    }

    const fields = 'fields' in app.auth ? app.auth.fields : [];
    for (const field of fields) {
      const value = credentials[field.key];
      if (
        field.required &&
        (typeof value !== 'string' || value.trim().length === 0)
      ) {
        throw new UnprocessableEntityException(`${field.label} is required`);
      }
    }
    for (const [key, value] of Object.entries(credentials)) {
      if (typeof value !== 'string') {
        throw new UnprocessableEntityException(`${key} must be a string`);
      }
      credentials[key] = value.trim();
    }

    let externalAccountId: string = randomUUID();
    let displayName = dto.displayName?.trim() || app.name;
    let scopes: string[] = [];
    let expiresAt: Date | undefined;
    if (app.verify) {
      const identity = await this.verify(app.verify, credentials);
      externalAccountId = identity.externalAccountId;
      displayName = dto.displayName?.trim() || identity.displayName;
      scopes = identity.scopes ?? [];
      expiresAt = identity.expiresAt;
    }

    const duplicate = await this.prisma.connection.findFirst({
      where: { userId, appId: dto.appId, externalAccountId },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException('This account is already connected');
    }

    const encrypted = this.crypto.encryptForConnection(
      { userId, appId: dto.appId, externalAccountId },
      credentials,
    );
    const created = await this.prisma.connection.create({
      data: {
        userId,
        appId: dto.appId,
        displayName,
        externalAccountId,
        authType: app.auth.type,
        credentialsEnc: new Uint8Array(encrypted.credentialsEnc),
        keyVersion: encrypted.keyVersion,
        scopes,
        expiresAt,
        status: 'active',
      },
    });

    return this.resource(created);
  }

  async grant(
    userId: string,
    appId: string,
    credentials: Record<string, string>,
    tokenExpiresAt?: Date,
  ): Promise<ConnectionResourceDto> {
    const app = findApp(appId);
    if (!app || !(await this.custom.owns(userId, appId))) {
      throw new UnprocessableEntityException(`Unknown app ${appId}`);
    }
    if (!app.verify) {
      throw new UnprocessableEntityException(
        `${app.name} cannot verify an OAuth account`,
      );
    }

    const identity = await this.verify(app.verify, credentials);
    const encrypted = this.crypto.encryptForConnection(
      { userId, appId, externalAccountId: identity.externalAccountId },
      credentials,
    );
    const expiresAt = identity.expiresAt ?? tokenExpiresAt ?? null;
    const existing = await this.prisma.connection.findFirst({
      where: { userId, appId, externalAccountId: identity.externalAccountId },
    });
    if (existing) {
      const updated = await this.prisma.connection.update({
        where: { id: existing.id },
        data: {
          displayName: identity.displayName,
          authType: app.auth.type,
          credentialsEnc: new Uint8Array(encrypted.credentialsEnc),
          keyVersion: encrypted.keyVersion,
          scopes: identity.scopes ?? [],
          expiresAt,
          status: 'active',
          lastError: null,
          lastRefreshedAt: new Date(),
        },
      });
      return this.resource(updated);
    }

    const created = await this.prisma.connection.create({
      data: {
        userId,
        appId,
        displayName: identity.displayName,
        externalAccountId: identity.externalAccountId,
        authType: app.auth.type,
        credentialsEnc: new Uint8Array(encrypted.credentialsEnc),
        keyVersion: encrypted.keyVersion,
        scopes: identity.scopes ?? [],
        expiresAt,
        status: 'active',
        lastRefreshedAt: new Date(),
      },
    });
    return this.resource(created);
  }

  @Cron('*/5 * * * *')
  async scheduledRefresh(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      const result = await this.refreshDueConnections();
      if (result.checked > 0) {
        this.logger.log(
          `OAuth refresh pass: ${result.refreshed}/${result.checked} refreshed, ${result.failed} failed`,
        );
      }
    } catch (error) {
      this.logger.error(
        `OAuth refresh pass failed: ${(error as Error).message}`,
      );
    } finally {
      this.refreshing = false;
    }
  }

  async refreshDueConnections(
    now: Date = new Date(),
  ): Promise<{ checked: number; refreshed: number; failed: number }> {
    const dueAt = new Date(now.getTime() + 5 * 60_000);
    const rows = await this.prisma.connection.findMany({
      where: {
        status: 'active',
        authType: 'oauth2',
        expiresAt: { not: null, lte: dueAt },
      },
      orderBy: { expiresAt: 'asc' },
      take: 100,
    });
    let refreshed = 0;
    let failed = 0;
    for (const row of rows) {
      try {
        if (await this.refreshConnection(row)) refreshed += 1;
      } catch (error) {
        failed += 1;
        if (error instanceof ActionError && error.kind === 'auth_expired') {
          await this.markCredentialRejected(row.id, error.message).catch(
            () => undefined,
          );
        } else {
          this.logger.warn(
            `OAuth refresh failed for connection ${row.id}: ${(error as Error).message}`,
          );
        }
      }
    }
    return { checked: rows.length, refreshed, failed };
  }

  private async refreshConnection(row: Connection): Promise<boolean> {
    const app = findApp(row.appId);
    if (app?.auth.type !== 'oauth2' || !app.auth.refresh) return false;
    const credentials = this.decrypt(row);
    const refreshToken = credentials.refreshToken;
    if (typeof refreshToken !== 'string' || !refreshToken) return false;

    const tokens = await app.auth.refresh(toAppCredential(row, credentials));
    const merged = {
      ...credentials,
      accessToken: tokens.accessToken,
      refreshToken:
        typeof tokens.refreshToken === 'string' && tokens.refreshToken
          ? tokens.refreshToken
          : refreshToken,
    };
    const encrypted = this.crypto.encrypt(merged);
    await this.prisma.connection.update({
      where: { id: row.id },
      data: {
        credentialsEnc: new Uint8Array(encrypted.credentialsEnc),
        keyVersion: encrypted.keyVersion,
        expiresAt: new Date(tokens.expiresAt ?? Date.now() + 3_600_000),
        lastRefreshedAt: new Date(),
        status: 'active',
        lastError: null,
      },
    });
    return true;
  }

  private async revokeAtProvider(row: Connection): Promise<void> {
    let credentials: Record<string, unknown>;
    try {
      credentials = this.decrypt(row);
    } catch {
      return;
    }
    await revokeProviderToken(row.appId, credentials);
  }

  async test(userId: string, id: string): Promise<ConnectionTestDto> {
    const row = await this.own(userId, id);
    const app = findApp(row.appId);
    let credentials: Record<string, unknown>;
    try {
      credentials = this.decrypt(row);
    } catch (error) {
      if (!isCredentialReadError(error)) throw error;
      return { ok: false, account: row.displayName, message: error.message };
    }

    if (typeof credentials.instanceUrl === 'string') {
      try {
        credentials.instanceUrl = assertSafeBaseUrl(credentials.instanceUrl);
      } catch (error) {
        throw new UnprocessableEntityException((error as Error).message);
      }
    }

    if (!app?.verify) {
      return { ok: true, account: row.displayName };
    }

    try {
      const identity = await app.verify(credentials);
      await this.prisma.connection.update({
        where: { id },
        data: {
          status: 'active',
          lastError: null,
          lastRefreshedAt: new Date(),
          displayName: identity.displayName,
          externalAccountId: identity.externalAccountId,
          scopes: identity.scopes ?? [],
          ...(identity.expiresAt ? { expiresAt: identity.expiresAt } : {}),
        },
      });
      return {
        ok: true,
        account: identity.displayName,
        scopes: identity.scopes,
      };
    } catch (error) {
      const message = this.message(error);
      await this.prisma.connection.update({
        where: { id },
        data: { status: 'error', lastError: message },
      });
      return { ok: false, account: row.displayName, message };
    }
  }

  async revoke(userId: string, id: string): Promise<void> {
    const row = await this.own(userId, id);
    await this.revokeAtProvider(row);

    await this.prisma.$transaction(async (tx) => {
      await tx.connection.update({
        where: { id },
        data: { status: 'revoked', lastError: 'Disconnected by the user' },
      });
      await this.disableDependents(
        tx,
        id,
        'Connection revoked',
        'A connection was disconnected',
      );
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    const row = await this.own(userId, id);
    await this.revokeAtProvider(row);

    await this.prisma.$transaction(async (tx) => {
      await this.disableDependents(
        tx,
        id,
        'Connection deleted',
        'A connection was deleted',
      );
      await tx.workflowTrigger.updateMany({
        where: { connectionId: id },
        data: { connectionId: null },
      });
      await tx.connection.delete({ where: { id } });
    });
  }

  async markCredentialRejected(
    connectionId: string,
    message: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.connection.update({
        where: { id: connectionId },
        data: { status: 'error', lastError: message },
      });
      const triggers = await tx.workflowTrigger.findMany({
        where: { connectionId },
        select: { workflowId: true },
      });
      await tx.workflowTrigger.updateMany({
        where: { connectionId },
        data: { enabled: false, nextRunAt: null, lastError: message },
      });
      const workflowIds = triggers.map((trigger) => trigger.workflowId);
      if (workflowIds.length > 0) {
        await tx.workflow.updateMany({
          where: { id: { in: workflowIds } },
          data: { status: 'error', statusReason: message },
        });
      }
    });
  }

  private async disableDependents(
    tx: Prisma.TransactionClient,
    id: string,
    triggerError: string,
    workflowReason: string,
  ): Promise<void> {
    const triggers = await tx.workflowTrigger.findMany({
      where: { connectionId: id },
      select: { workflowId: true },
    });
    const links = await tx.workflowConnection.findMany({
      where: { connectionId: id },
      select: { workflowId: true },
    });
    await tx.workflowTrigger.updateMany({
      where: { connectionId: id },
      data: { enabled: false, nextRunAt: null, lastError: triggerError },
    });
    const workflowIds = [
      ...new Set([
        ...triggers.map((trigger) => trigger.workflowId),
        ...links.map((link) => link.workflowId),
      ]),
    ];
    if (workflowIds.length > 0) {
      await tx.workflow.updateMany({
        where: { id: { in: workflowIds } },
        data: { status: 'error', statusReason: workflowReason },
      });
    }
  }

  private async verify(
    verify: NonNullable<ReturnType<typeof findApp>>['verify'],
    credentials: Record<string, unknown>,
  ) {
    try {
      return await verify(credentials);
    } catch (error) {
      throw new UnprocessableEntityException(this.message(error));
    }
  }

  private message(error: unknown): string {
    if (error instanceof ActionError || error instanceof Error) {
      return error.message;
    }
    return 'Could not verify the credentials';
  }

  private decrypt(row: {
    credentialsEnc: Uint8Array;
    keyVersion: number;
    userId: string;
    appId: string;
    externalAccountId: string;
  }) {
    return this.crypto.decryptForConnection(
      {
        userId: row.userId,
        appId: row.appId,
        externalAccountId: row.externalAccountId,
      },
      row.credentialsEnc,
      row.keyVersion,
    );
  }

  private async own(userId: string, id: string) {
    const row = await this.prisma.connection.findFirst({
      where: { id, userId },
    });
    if (!row) throw new NotFoundException('Connection not found');
    return row;
  }

  private resource(row: {
    id: string;
    appId: string;
    displayName: string;
    status: string;
    lastError: string | null;
    disabledByAdminAt?: Date | null;
  }): ConnectionResourceDto {
    return {
      id: row.id,
      appId: row.appId,
      appName: findApp(row.appId)?.name ?? row.appId,
      account: row.displayName,
      status: row.status,
      lastError: row.disabledByAdminAt
        ? 'Disabled by an administrator'
        : row.lastError,
    };
  }
}
