import type { Prisma, User } from '../../generated/prisma/client';
import { roleForVerifiedEmail } from '../../admin/bootstrap-admin';
import { suspensionMessage } from '../../users/user-access';
import type { PrismaService } from '../../prisma/prisma.service';
import { normalizeLocale } from '../../i18n/server-messages';
import type { ConnectionCryptoService } from '../../connections/connection-crypto.service';
import type { TokenService } from '../token.service';
import type { UsersService } from '../../users/users.service';
import type { OidcProviderRecord } from './oidc-provider.service';
import { OidcProviderService } from './oidc-provider.service';
import { OidcClient } from './oidc.client';
import {
  OidcBadRequestError,
  OidcLinkRequiredError,
  OidcNotFoundError,
  OidcUnauthorizedError,
} from './oidc.errors';
import {
  createLinkToken,
  pkceChallenge,
  randomOpaqueToken,
  verifyLinkToken,
  type IdTokenClaims,
  type LinkTokenClaims,
} from './oidc-crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const LINK_TTL_SECONDS = 10 * 60;

export { OidcLinkRequiredError } from './oidc.errors';

export interface OidcAuthorizeResult {
  url: string;
  state: string;
}

export interface OidcLoginSuccess {
  kind: 'success';
  user: User;
  tokens: { accessToken: string; refreshToken: string };
}

export interface OidcLoginLinkRequired {
  kind: 'link_required';
  linkToken: string;
  email: string;
}

export type OidcLoginResult = OidcLoginSuccess | OidcLoginLinkRequired;

export interface OidcIdentityResult {
  provider: string;
  subject: string;
  emailAtLink: string | null;
  linkedAt: Date;
}

export class OidcService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providerService: OidcProviderService,
    private readonly client: OidcClient,
    private readonly crypto: ConnectionCryptoService,
    private readonly tokens: TokenService,
    private readonly users: UsersService,
    private readonly jwtSecret: string,
  ) {}

  async providers(): Promise<OidcProviderRecord[]> {
    return this.providerService.findAll();
  }

  async authorize(
    id: string | undefined,
    redirectUri: string,
    mobile = false,
  ): Promise<OidcAuthorizeResult> {
    const providers = await this.providerService.findAll();
    let provider: OidcProviderRecord;
    try {
      provider = this.providerService.requireProvider(providers, id);
      this.providerService.assertRedirectUri(provider, redirectUri);
    } catch {
      throw new OidcBadRequestError(
        'OIDC provider or redirect URI is not allowed',
      );
    }

    const verifier = randomOpaqueToken();
    const state = randomOpaqueToken();
    const encrypted = this.crypto.encrypt({ verifier });
    await this.prisma.oAuthState.create({
      data: {
        state,
        purpose: 'login',
        target: mobile ? `${provider.id}:mobile` : provider.id,
        redirectUri,
        codeVerifierEnc: Uint8Array.from(encrypted.credentialsEnc),
        keyVersion: encrypted.keyVersion,
        expiresAt: new Date(Date.now() + STATE_TTL_MS),
      },
    });

    const discovery = await this.client.discovery(provider);
    const url = new URL(discovery.authorization_endpoint);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', provider.clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('scope', provider.scopes);
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', state);
    url.searchParams.set('code_challenge', pkceChallenge(verifier));
    url.searchParams.set('code_challenge_method', 'S256');

    return { url: url.toString(), state };
  }

  async isMobileState(state: string): Promise<boolean> {
    const found = await this.prisma.oAuthState.findUnique({ where: { state } });
    return (
      found?.purpose === 'login' &&
      found.target.endsWith(':mobile') &&
      found.expiresAt > new Date()
    );
  }

  async callback(
    code: string,
    state: string,
    redirectUri?: string,
  ): Promise<OidcLoginResult> {
    if (!code || !state) {
      throw new OidcBadRequestError('Invalid OIDC callback');
    }

    const oauthState = await this.prisma.$transaction(async (tx) => {
      const found = await tx.oAuthState.findUnique({ where: { state } });
      if (
        !found ||
        found.purpose !== 'login' ||
        found.expiresAt <= new Date()
      ) {
        return null;
      }
      const deleted = await tx.oAuthState.deleteMany({
        where: { state, expiresAt: { gt: new Date() } },
      });
      return deleted.count === 1 ? found : null;
    });
    if (!oauthState || !oauthState.codeVerifierEnc) {
      throw new OidcUnauthorizedError('Invalid or expired OIDC state');
    }

    const providers = await this.providerService.findAll();
    const providerId = oauthState.target.replace(/:mobile$/, '');
    const provider = this.providerService.requireProvider(
      providers,
      providerId,
    );
    if (redirectUri && oauthState.redirectUri !== redirectUri) {
      throw new OidcUnauthorizedError('Redirect URI does not match');
    }

    const { verifier } = this.crypto.decrypt(
      oauthState.codeVerifierEnc,
      oauthState.keyVersion,
    ) as {
      verifier?: unknown;
    };
    if (typeof verifier !== 'string') {
      throw new OidcUnauthorizedError('Invalid OIDC state');
    }

    const discovery = await this.client.discovery(provider);
    const tokens = await this.client.exchangeCode(
      provider,
      discovery,
      code,
      verifier,
      oauthState.redirectUri,
    );
    const claims = await this.client.verifyIdToken(
      provider,
      discovery,
      tokens.idToken,
      state,
    );
    const profile = await this.client.userinfo(
      provider,
      discovery,
      tokens.accessToken,
    );
    if (profile.sub && profile.sub !== claims.sub) {
      throw new OidcUnauthorizedError('OIDC subject mismatch');
    }
    const email = claims.email ?? profile.email;
    const emailVerified =
      claims.emailVerified === true || profile.email_verified === true;
    if (!email || !emailVerified) {
      throw new OidcBadRequestError(
        'The identity provider did not return a verified email address',
      );
    }

    return this.resolveUser(provider, claims, profile, email);
  }

  async link(userId: string, linkToken: string): Promise<{ provider: string }> {
    let claims: LinkTokenClaims;
    try {
      claims = verifyLinkToken(linkToken, this.jwtSecret, Date.now());
    } catch {
      throw new OidcUnauthorizedError('Invalid or expired identity link token');
    }

    const user = await this.users.findById(userId);
    if (!user) throw new OidcUnauthorizedError('User not found');
    if (user.email.toLowerCase() !== claims.email.toLowerCase()) {
      throw new OidcBadRequestError(
        'The external identity belongs to a different email address',
      );
    }
    await this.createIdentity(user.id, claims.provider, claims.sub, user.email);
    await this.audit(userId, 'auth.oidc_link', { provider: claims.provider });
    return { provider: claims.provider };
  }

  async identities(userId: string): Promise<OidcIdentityResult[]> {
    const rows = await this.prisma.userIdentity.findMany({
      where: { userId },
      orderBy: { linkedAt: 'asc' },
    });
    return rows.map((row) => ({
      provider: row.provider,
      subject: row.subject,
      emailAtLink: row.emailAtLink,
      linkedAt: row.linkedAt,
    }));
  }

  async unlink(
    userId: string,
    provider: string,
  ): Promise<{ success: boolean }> {
    const user = await this.users.findById(userId);
    if (!user) throw new OidcUnauthorizedError('User not found');

    const identities = await this.prisma.userIdentity.findMany({
      where: { userId },
      select: { id: true },
    });
    const identity = identities.length === 1 ? identities[0] : null;
    if (
      identities.length === 1 &&
      !user.passwordHash &&
      identity &&
      (await this.prisma.userIdentity.count({
        where: { id: identity.id, provider },
      })) === 1
    ) {
      throw new OidcBadRequestError(
        'Add a password before unlinking your last external identity',
      );
    }

    const deleted = await this.prisma.userIdentity.deleteMany({
      where: { userId, provider },
    });
    if (deleted.count === 0) throw new OidcNotFoundError('Identity not found');
    await this.audit(userId, 'auth.oidc_unlink', { provider });
    return { success: true };
  }

  private async resolveUser(
    provider: OidcProviderRecord,
    claims: IdTokenClaims,
    profile: { name?: string; preferred_username?: string },
    email: string,
  ): Promise<OidcLoginResult> {
    const existing = await this.prisma.userIdentity.findUnique({
      where: {
        provider_subject: { provider: provider.id, subject: claims.sub },
      },
      include: { user: true },
    });
    if (existing) {
      return this.signIn(existing.user, 'auth.oidc_login', provider.id);
    }

    const localUser = await this.users.findByEmail(email);
    if (localUser) {
      const linkToken = createLinkToken(
        { provider: provider.id, sub: claims.sub, email },
        this.jwtSecret,
        Date.now(),
        LINK_TTL_SECONDS,
      );
      throw new OidcLinkRequiredError(linkToken, email);
    }

    const created = await this.createUser(provider, claims, profile, email);
    return this.signIn(created, 'auth.oidc_signup', provider.id);
  }

  private async createUser(
    provider: OidcProviderRecord,
    claims: IdTokenClaims,
    profile: { name?: string; preferred_username?: string },
    email: string,
  ): Promise<User> {
    const username = await this.uniqueUsername(
      profile.preferred_username ??
        claims.preferredUsername ??
        claims.name ??
        email,
    );
    return this.prisma.$transaction(async (tx) => {
      const role = roleForVerifiedEmail(email);
      const user = await tx.user.create({
        data: {
          email,
          username,
          passwordHash: null,
          emailVerifiedAt: new Date(),
          status: 'active',
          locale: normalizeLocale(claims.locale) ?? 'en',
          role,
        },
      });
      if (role === 'admin') {
        await tx.auditLog.create({
          data: {
            actorType: 'system',
            action: 'admin.user.bootstrap',
            targetType: 'user',
            targetId: user.id,
            metadata: { via: 'ADMIN_EMAIL', at: 'oidc_signup' },
          },
        });
      }
      await tx.userIdentity.create({
        data: {
          userId: user.id,
          provider: provider.id,
          subject: claims.sub,
          emailAtLink: email,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          actorType: 'user',
          action: 'auth.oidc_signup',
          targetType: 'user',
          targetId: user.id,
          metadata: { provider: provider.id } as Prisma.InputJsonValue,
        },
      });
      return user;
    });
  }

  private async createIdentity(
    userId: string,
    provider: string,
    subject: string,
    email: string,
  ): Promise<void> {
    await this.prisma.userIdentity.create({
      data: { userId, provider, subject, emailAtLink: email },
    });
  }

  private async uniqueUsername(source: string): Promise<string> {
    const base =
      source
        .split('@')[0]
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '')
        .slice(0, 56) || 'user';
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = attempt === 0 ? base : `${base}-${attempt}`;
      if (!(await this.users.findByUsername(candidate))) return candidate;
    }
    return `${base}-${randomOpaqueToken(8)}`;
  }

  private async signIn(
    user: User,
    action: 'auth.oidc_login' | 'auth.oidc_signup',
    provider: string,
  ): Promise<OidcLoginSuccess> {
    if (user.status !== 'active') {
      throw new OidcUnauthorizedError(
        user.status === 'suspended'
          ? suspensionMessage(user)
          : 'This account cannot sign in',
      );
    }
    const tokens = await this.tokens.generateTokens(user);
    if (action === 'auth.oidc_login') {
      await this.audit(user.id, action, { provider });
    }
    return { kind: 'success', user, tokens };
  }

  private async audit(
    userId: string,
    action: string,
    metadata: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        actorType: 'user',
        action,
        targetType: 'user',
        targetId: userId,
        metadata,
      },
    });
  }
}
