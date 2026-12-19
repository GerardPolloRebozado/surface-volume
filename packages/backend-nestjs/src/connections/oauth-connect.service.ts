import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { findApp } from '../apps';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { CustomConnectorService } from '../custom-connectors/custom-connector.service';
import { ConnectionCryptoService } from './connection-crypto.service';
import { ConnectionsService } from './connections.service';
import { OAUTH_PROVIDERS, oauthCallbackUrl } from './oauth-providers';

const STATE_TTL_MS = 10 * 60 * 1000;

export type OAuthClientKind = 'web' | 'mobile';

export interface OAuthCallbackQuery {
  code?: string;
  state?: string;
  error?: string;
}

interface ConsumedState {
  userId: string;
  appId: string;
  mobile: boolean;
  redirectUri: string;
  verifier?: string;
}

type ConsumeResult =
  | { ok: true; value: ConsumedState }
  | { ok: false; mobile: boolean; appId: string };

interface ExchangedTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
}

@Injectable()
export class OAuthConnectService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: ConnectionCryptoService,
    private readonly connections: ConnectionsService,
    private readonly custom: CustomConnectorService,
    private readonly audit: AuditService,
  ) {}

  async authorize(
    userId: string,
    appId: string,
    client: OAuthClientKind,
  ): Promise<{ url: string }> {
    const app = findApp(appId);
    if (!app || !(await this.custom.owns(userId, appId))) {
      throw new UnprocessableEntityException(`Unknown app ${appId}`);
    }
    if (app.auth.type !== 'oauth2') {
      throw new UnprocessableEntityException(`${app.name} does not use OAuth`);
    }

    const provider = OAUTH_PROVIDERS[app.auth.provider];
    const clientId = process.env[provider.clientIdEnv];
    const clientSecret = process.env[provider.clientSecretEnv];
    if (!clientId || !clientSecret) {
      throw new UnprocessableEntityException(
        `${provider.label} OAuth client is not configured`,
      );
    }

    const redirectUri = oauthCallbackUrl();
    const verifier = app.auth.pkce ? randomOpaqueToken() : undefined;
    const state = randomOpaqueToken();
    const encrypted = verifier ? this.crypto.encrypt({ verifier }) : undefined;
    await this.prisma.oAuthState.create({
      data: {
        state,
        userId,
        purpose: 'connect',
        target: client === 'mobile' ? `${appId}:mobile` : appId,
        redirectUri,
        codeVerifierEnc: encrypted
          ? Uint8Array.from(encrypted.credentialsEnc)
          : null,
        keyVersion: encrypted?.keyVersion ?? null,
        expiresAt: new Date(Date.now() + STATE_TTL_MS),
      },
    });

    const url = new URL(app.auth.authorizeUrl);
    for (const [key, value] of Object.entries(provider.authorizeParams)) {
      url.searchParams.set(key, value);
    }
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    if (app.auth.scopes.length > 0) {
      url.searchParams.set('scope', app.auth.scopes.join(' '));
    }
    url.searchParams.set('state', state);
    if (verifier) {
      url.searchParams.set('code_challenge', pkceChallenge(verifier));
      url.searchParams.set('code_challenge_method', 'S256');
    }
    return { url: url.toString() };
  }

  async callback(query: OAuthCallbackQuery): Promise<{ location: string }> {
    if (!query.state) return { location: this.location(false, '', 'expired') };
    const consumed = await this.consume(query.state);
    if (consumed.ok === false) {
      return {
        location: this.location(consumed.mobile, consumed.appId, 'expired'),
      };
    }
    const session = consumed.value;

    if (query.error) {
      const reason =
        query.error === 'access_denied' ? 'denied' : 'exchange_failed';
      return {
        location: this.location(session.mobile, session.appId, reason),
      };
    }
    if (!query.code) {
      return {
        location: this.location(
          session.mobile,
          session.appId,
          'exchange_failed',
        ),
      };
    }

    try {
      const tokens = await this.exchange(
        session.appId,
        query.code,
        session.redirectUri,
        session.verifier,
      );
      const credentials: Record<string, string> = {
        accessToken: tokens.accessToken,
      };
      if (tokens.refreshToken) credentials.refreshToken = tokens.refreshToken;
      const connection = await this.connections.grant(
        session.userId,
        session.appId,
        credentials,
        tokens.expiresAt,
      );
      await this.audit.record({
        actorId: session.userId,
        actorType: 'user',
        action: 'connection.grant',
        targetType: 'connection',
        targetId: connection.id,
        metadata: { appId: session.appId },
      });
      return { location: this.location(session.mobile, session.appId, 'ok') };
    } catch {
      return {
        location: this.location(
          session.mobile,
          session.appId,
          'exchange_failed',
        ),
      };
    }
  }

  private async consume(state: string): Promise<ConsumeResult> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const found = await tx.oAuthState.findUnique({ where: { state } });
      if (!found || found.purpose !== 'connect' || !found.userId) {
        return { row: null, usable: false };
      }
      if (found.expiresAt <= new Date()) {
        return { row: found, usable: false };
      }
      const deleted = await tx.oAuthState.deleteMany({
        where: { state, expiresAt: { gt: new Date() } },
      });
      return {
        row: deleted.count === 1 ? found : null,
        usable: deleted.count === 1,
      };
    });
    if (!outcome.usable || !outcome.row?.userId) {
      const client = outcome.row
        ? this.targetClient(outcome.row.target)
        : { mobile: false, appId: '' };
      return { ok: false, ...client };
    }

    const client = this.targetClient(outcome.row.target);
    let verifier: string | undefined;
    if (outcome.row.codeVerifierEnc) {
      try {
        const decrypted = this.crypto.decrypt(
          outcome.row.codeVerifierEnc,
          outcome.row.keyVersion,
        ) as {
          verifier?: unknown;
        };
        if (
          typeof decrypted.verifier !== 'string' ||
          decrypted.verifier.length === 0
        ) {
          return { ok: false, ...client };
        }
        verifier = decrypted.verifier;
      } catch {
        return { ok: false, ...client };
      }
    }
    return {
      ok: true,
      value: {
        userId: outcome.row.userId,
        redirectUri: outcome.row.redirectUri,
        verifier,
        ...client,
      },
    };
  }

  private targetClient(target: string): { mobile: boolean; appId: string } {
    const mobile = target.endsWith(':mobile');
    return {
      mobile,
      appId: mobile ? target.slice(0, -':mobile'.length) : target,
    };
  }

  private async exchange(
    appId: string,
    code: string,
    redirectUri: string,
    verifier?: string,
  ): Promise<ExchangedTokens> {
    const app = findApp(appId);
    if (!app || app.auth.type !== 'oauth2') {
      throw new UnprocessableEntityException(`Unknown app ${appId}`);
    }
    if (app.auth.pkce && !verifier) {
      throw new UnprocessableEntityException('Missing PKCE verifier');
    }
    const provider = OAUTH_PROVIDERS[app.auth.provider];
    const clientId = process.env[provider.clientIdEnv];
    const clientSecret = process.env[provider.clientSecretEnv];
    if (!clientId || !clientSecret) {
      throw new UnprocessableEntityException(
        `${provider.label} OAuth client is not configured`,
      );
    }

    const fields: Record<string, string> = {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    };
    if (app.auth.pkce && verifier) fields.code_verifier = verifier;
    if (provider.tokenAuth === 'body' || provider.tokenAuth === 'pkce') {
      fields.client_id = clientId;
    }
    if (provider.tokenAuth === 'body') {
      fields.client_secret = clientSecret;
    }
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (provider.tokenAuth === 'basic') {
      headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64')}`;
    }
    const body =
      provider.tokenBody === 'json'
        ? JSON.stringify(fields)
        : new URLSearchParams(fields).toString();
    headers['Content-Type'] =
      provider.tokenBody === 'json'
        ? 'application/json'
        : 'application/x-www-form-urlencoded';

    let response: Response;
    try {
      response = await fetch(app.auth.tokenUrl, {
        method: 'POST',
        headers,
        body,
      });
    } catch {
      throw new UnprocessableEntityException('Token exchange failed');
    }
    if (!response.ok) {
      await response.arrayBuffer().catch(() => undefined);
      throw new UnprocessableEntityException('Token exchange failed');
    }
    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new UnprocessableEntityException('Token exchange failed');
    }
    return readTokens(parsed);
  }

  private location(
    mobile: boolean,
    appId: string,
    status: 'ok' | 'denied' | 'expired' | 'exchange_failed',
  ): string {
    if (mobile && appId) {
      const url = new URL('surfacevolume://connections/callback');
      url.searchParams.set('app', appId);
      url.searchParams.set('status', status === 'ok' ? 'ok' : 'error');
      if (status !== 'ok') url.searchParams.set('reason', status);
      return url.toString();
    }
    const web = (process.env.WEB_URL ?? 'http://localhost:4321').replace(
      /\/$/,
      '',
    );
    const url = new URL('/services', `${web}/`);
    if (status === 'ok') {
      url.searchParams.set('connected', appId);
      return url.toString();
    }
    url.searchParams.set('oauth', 'error');
    url.searchParams.set('reason', status);
    return url.toString();
  }
}

function randomOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

function readTokens(body: unknown): ExchangedTokens {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new UnprocessableEntityException('Token exchange failed');
  }
  const record = body as Record<string, unknown>;
  const accessToken = record.access_token;
  if (typeof accessToken !== 'string' || accessToken.length === 0) {
    throw new UnprocessableEntityException('Token exchange failed');
  }
  const refreshToken = record.refresh_token;
  const expiresIn = Number(record.expires_in);
  return {
    accessToken,
    ...(typeof refreshToken === 'string' && refreshToken.length > 0
      ? { refreshToken }
      : {}),
    ...(Number.isFinite(expiresIn) && expiresIn > 0
      ? { expiresAt: new Date(Date.now() + expiresIn * 1000) }
      : {}),
  };
}
