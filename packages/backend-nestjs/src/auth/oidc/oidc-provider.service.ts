import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ConnectionCryptoService } from '../../connections/connection-crypto.service';
import { assertAllowedRedirectUri, loadOidcConfig } from './oidc.config.loader';

const APP_URL = process.env.APP_URL ?? 'http://localhost:8080';
const WEB_URL = (process.env.WEB_URL ?? 'http://localhost:4321').replace(
  /\/$/,
  '',
);
const DEFAULT_REDIRECT_URI =
  process.env.OIDC_REDIRECT_URI?.trim() ?? `${APP_URL}/auth/oidc/callback`;
const ALLOW_HTTP = process.env.ALLOW_PRIVATE_EGRESS === '1';

export interface OidcProviderRecord {
  id: string;
  name: string;
  iconUrl?: string | null;
  issuer: string;
  clientId: string;
  clientSecret: string | null;
  scopes: string;
  enabled: boolean;
  redirectUri: string;
  postLoginUrl: string;
  linkRedirectUrl: string;
  allowedRedirectUris: string[];
  timeoutMs: number;
  allowHttp: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

@Injectable()
export class OidcProviderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: ConnectionCryptoService,
  ) {}

  private secretFields(secret: string | null | undefined): {
    clientSecret: null;
    clientSecretEnc: Uint8Array<ArrayBuffer> | null;
    clientSecretKeyVersion: number | null;
  } {
    if (!secret) {
      return {
        clientSecret: null,
        clientSecretEnc: null,
        clientSecretKeyVersion: null,
      };
    }
    const encrypted = this.crypto.encryptSecret(secret);
    return {
      clientSecret: null,
      clientSecretEnc: encrypted.secretEnc,
      clientSecretKeyVersion: encrypted.keyVersion,
    };
  }

  private envProviders(): OidcProviderRecord[] {
    return loadOidcConfig(process.env).providers.map((p) => ({
      ...p,
      enabled: true,
    }));
  }

  private mergeProviders(dbRows: OidcProviderRecord[]): OidcProviderRecord[] {
    const byId = new Map<string, OidcProviderRecord>();
    for (const p of this.envProviders()) {
      byId.set(p.id, p);
    }
    for (const row of dbRows) {
      byId.set(row.id, row);
    }
    return Array.from(byId.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }

  async findAll(): Promise<OidcProviderRecord[]> {
    const rows = await this.prisma.oidcProvider.findMany({
      where: { enabled: true },
      orderBy: { name: 'asc' },
    });
    return this.mergeProviders(rows.map((row) => this.toRecord(row)));
  }

  async findAllIncludingDisabled(): Promise<OidcProviderRecord[]> {
    const rows = await this.prisma.oidcProvider.findMany({
      orderBy: { name: 'asc' },
    });
    return this.mergeProviders(rows.map((row) => this.toRecord(row)));
  }

  async findById(id: string): Promise<OidcProviderRecord | null> {
    const row = await this.prisma.oidcProvider.findUnique({ where: { id } });
    if (row) return this.toRecord(row);
    return this.envProviders().find((p) => p.id === id) ?? null;
  }

  async findByIssuerAndClientId(
    issuer: string,
    clientId: string,
  ): Promise<OidcProviderRecord | null> {
    const row = await this.prisma.oidcProvider.findFirst({
      where: { issuer, clientId },
    });
    if (row) return this.toRecord(row);
    return (
      this.envProviders().find(
        (p) => p.issuer === issuer && p.clientId === clientId,
      ) ?? null
    );
  }

  async create(data: CreateOidcProviderInput): Promise<OidcProviderRecord> {
    const existing = await this.findByIssuerAndClientId(
      data.issuer,
      data.clientId,
    );
    if (existing) {
      throw new BadRequestException(
        'A provider with this issuer and client id already exists',
      );
    }
    const row = await this.prisma.oidcProvider.create({
      data: {
        name: data.name,
        issuer: data.issuer,
        clientId: data.clientId,
        ...this.secretFields(data.clientSecret),
        scopes: data.scopes ?? 'openid profile email',
        enabled: data.enabled ?? true,
      },
    });
    return this.toRecord(row);
  }

  async update(
    id: string,
    data: UpdateOidcProviderInput,
  ): Promise<OidcProviderRecord> {
    const row = await this.prisma.oidcProvider.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('OIDC provider not found');

    const newIssuer = data.issuer ?? row.issuer;
    const newClientId = data.clientId ?? row.clientId;
    if (newIssuer !== row.issuer || newClientId !== row.clientId) {
      const existing = await this.findByIssuerAndClientId(
        newIssuer,
        newClientId,
      );
      if (existing && existing.id !== id) {
        throw new BadRequestException(
          'A provider with this issuer and client id already exists',
        );
      }
    }

    const updated = await this.prisma.oidcProvider.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.issuer !== undefined ? { issuer: data.issuer } : {}),
        ...(data.clientId !== undefined ? { clientId: data.clientId } : {}),
        ...(data.clientSecret !== undefined
          ? this.secretFields(data.clientSecret)
          : {}),
        ...(data.scopes !== undefined ? { scopes: data.scopes } : {}),
        ...(data.enabled !== undefined ? { enabled: data.enabled } : {}),
      },
    });
    return this.toRecord(updated);
  }

  async delete(id: string): Promise<void> {
    const row = await this.prisma.oidcProvider.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('OIDC provider not found');
    await this.prisma.oidcProvider.delete({ where: { id } });
  }

  requireProvider(
    providers: OidcProviderRecord[],
    id: string | undefined,
  ): OidcProviderRecord {
    if (!providers || providers.length === 0) {
      throw new Error('No OIDC providers are configured');
    }
    if (!id) {
      if (providers.length === 1) return providers[0];
      throw new Error(
        'Multiple OIDC providers are configured; provider id is required',
      );
    }
    const provider = providers.find((p) => p.id === id);
    if (!provider) {
      throw new Error('Unknown OIDC provider');
    }
    return provider;
  }

  assertRedirectUri(provider: OidcProviderRecord, redirectUri: string): void {
    assertAllowedRedirectUri(provider, redirectUri);
  }

  private toRecord(row: {
    id: string;
    name: string;
    issuer: string;
    clientId: string;
    clientSecret: string | null;
    clientSecretEnc: Uint8Array | null;
    clientSecretKeyVersion: number | null;
    scopes: string;
    enabled: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): OidcProviderRecord {
    return {
      id: row.id,
      name: row.name,
      issuer: row.issuer.replace(/\/$/, ''),
      clientId: row.clientId,
      clientSecret: row.clientSecretEnc
        ? this.crypto.decryptSecret(
            row.clientSecretEnc,
            row.clientSecretKeyVersion,
          )
        : row.clientSecret,
      scopes: row.scopes || 'openid profile email',
      enabled: row.enabled,
      redirectUri: DEFAULT_REDIRECT_URI,
      postLoginUrl: `${WEB_URL}/workflows`,
      linkRedirectUrl: `${WEB_URL}/signin`,
      allowedRedirectUris: [DEFAULT_REDIRECT_URI],
      timeoutMs: 10_000,
      allowHttp: ALLOW_HTTP,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    } as OidcProviderRecord;
  }
}

export interface CreateOidcProviderInput {
  name: string;
  issuer: string;
  clientId: string;
  clientSecret?: string | null;
  scopes?: string;
  enabled?: boolean;
}

export interface UpdateOidcProviderInput {
  name?: string;
  issuer?: string;
  clientId?: string;
  clientSecret?: string | null;
  scopes?: string;
  enabled?: boolean;
}
