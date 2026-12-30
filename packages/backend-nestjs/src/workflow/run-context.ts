import { Injectable } from '@nestjs/common';
import { findApp } from '../apps';
import { ConnectionCryptoService } from '../connections/connection-crypto.service';
import type { Connection } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toAppCredential } from './app-credential';
import type { RunContext } from './context.types';
import type { AppCredential } from './credential.types';
import { createStore } from './store-adapter';
import { withSpan } from '../telemetry/tracing';

const REFRESH_SKEW_MS = 60_000;

interface BuildContextInput {
  workflowId: string;
  nodeId: string;
  runId?: string;
  idempotencyKey?: string;
  connectionId?: string | null;
  inputs: Record<string, unknown>;
}

@Injectable()
export class RunContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: ConnectionCryptoService,
  ) {}

  async build(input: BuildContextInput): Promise<RunContext> {
    return withSpan(
      'RunContextService.build',
      {
        'workflow.id': input.workflowId,
        'node.id': input.nodeId,
        'run.id': input.runId ?? '',
      },
      () => this.buildInner(input),
    );
  }

  private async buildInner(input: BuildContextInput): Promise<RunContext> {
    let credential: AppCredential | undefined;

    if (input.connectionId) {
      const connection = await this.prisma.connection.findUniqueOrThrow({
        where: { id: input.connectionId },
      });
      credential = await this.credentialFor(connection);
    }

    return {
      inputs: input.inputs,
      runId: input.runId,
      nodeId: input.nodeId,
      idempotencyKey: input.idempotencyKey,
      credential,
      store: createStore(this.prisma, input.workflowId, input.nodeId),
    };
  }

  private async credentialFor(connection: Connection): Promise<AppCredential> {
    const identity = {
      userId: connection.userId,
      appId: connection.appId,
      externalAccountId: connection.externalAccountId,
    };
    let credentials = this.crypto.decryptForConnection(
      identity,
      connection.credentialsEnc,
      connection.keyVersion,
    );
    const app = findApp(connection.appId);
    const refresh = app?.auth.type === 'oauth2' ? app.auth.refresh : undefined;
    const refreshToken = credentials.refreshToken;
    const due =
      !connection.expiresAt ||
      connection.expiresAt.getTime() <= Date.now() + REFRESH_SKEW_MS;
    if (
      refresh &&
      due &&
      typeof refreshToken === 'string' &&
      refreshToken.length > 0
    ) {
      try {
        const tokens = await refresh(toAppCredential(connection, credentials));
        credentials = {
          ...credentials,
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken ?? refreshToken,
        };
        const encrypted = this.crypto.encryptForConnection(
          identity,
          credentials,
        );
        const expiresAt = new Date(tokens.expiresAt ?? Date.now() + 3_600_000);
        await this.prisma.connection.update({
          where: { id: connection.id },
          data: {
            credentialsEnc: new Uint8Array(encrypted.credentialsEnc),
            keyVersion: encrypted.keyVersion,
            expiresAt,
            lastRefreshedAt: new Date(),
            status: 'active',
            lastError: null,
          },
        });
      } catch {
        // The stored access token is left in place. A 401 from the provider
        // still rejects the connection.
      }
    }
    return toAppCredential(connection, credentials);
  }
}
