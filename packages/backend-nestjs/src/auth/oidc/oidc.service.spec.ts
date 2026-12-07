import { createLinkToken } from './oidc-crypto';
import type { OidcProviderRecord } from './oidc-provider.service';
import type { OidcClient } from './oidc.client';
import { OidcService } from './oidc.service';
import {
  OidcBadRequestError,
  OidcLinkRequiredError,
  OidcUnauthorizedError,
} from './oidc.errors';
import type { PrismaService } from '../../prisma/prisma.service';
import type { ConnectionCryptoService } from '../../connections/connection-crypto.service';
import type { TokenService } from '../token.service';
import type { UsersService } from '../../users/users.service';
import type { User } from '../../generated/prisma/client';

const provider: OidcProviderRecord = {
  id: 'epitech',
  name: 'Epitech',
  issuer: 'https://idp.example.com',
  clientId: 'client-1',
  clientSecret: 'secret',
  scopes: 'openid profile email',
  enabled: true,
  redirectUri: 'http://localhost:8080/auth/oidc/callback',
  postLoginUrl: 'http://localhost:4321/workflows',
  linkRedirectUrl: 'http://localhost:4321/signin',
  allowedRedirectUris: [
    'http://localhost:8080/auth/oidc/callback',
    'surfacevolume://auth/callback',
  ],
  timeoutMs: 10_000,
  allowHttp: false,
};

const user = {
  id: 'user-1',
  email: 'user@example.com',
  username: 'user',
  status: 'active',
  passwordHash: null,
  role: 'user',
  tokenVersion: 0,
  createdAt: new Date(),
} as unknown as User;

const claims = {
  iss: provider.issuer,
  aud: provider.clientId,
  sub: 'provider-subject',
  exp: 2_000_000_000,
  iat: 1_900_000_000,
  nonce: 'state-1',
  email: 'user@example.com',
  emailVerified: true,
};

describe('OidcService', () => {
  let prisma: Record<string, unknown>;
  let providerService: {
    findAll: () => Promise<OidcProviderRecord[]>;
    requireProvider: (
      providers: OidcProviderRecord[],
      id: string | undefined,
    ) => OidcProviderRecord;
    assertRedirectUri: jest.Mock;
  };
  let client: Record<string, jest.Mock>;
  let crypto: { encrypt: jest.Mock; decrypt: jest.Mock };
  let tokens: { generateTokens: jest.Mock };
  let users: Record<string, jest.Mock>;
  let service: OidcService;

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      ),
      oAuthState: {
        create: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn().mockResolvedValue({
          state: 'state-1',
          purpose: 'login',
          target: 'epitech',
          redirectUri: provider.redirectUri,
          codeVerifierEnc: Uint8Array.from([1, 2, 3]),
          expiresAt: new Date(Date.now() + 60_000),
        }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      userIdentity: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      user: { create: jest.fn().mockResolvedValue(user) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    providerService = {
      findAll: jest.fn().mockResolvedValue([provider]),
      requireProvider: (_providers: OidcProviderRecord[], id?: string) => {
        if (id && id !== provider.id) throw new Error('Unknown OIDC provider');
        return provider;
      },
      assertRedirectUri: jest.fn(),
    };
    client = {
      discovery: jest.fn().mockResolvedValue({
        issuer: provider.issuer,
        authorization_endpoint: 'https://idp.example.com/authorize',
        token_endpoint: 'https://idp.example.com/token',
        jwks_uri: 'https://idp.example.com/jwks',
      }),
      exchangeCode: jest.fn().mockResolvedValue({
        accessToken: 'access',
        idToken: 'id-token',
        refreshToken: null,
      }),
      verifyIdToken: jest.fn().mockResolvedValue(claims),
      userinfo: jest.fn().mockResolvedValue({}),
    };
    crypto = {
      encrypt: jest.fn().mockReturnValue({
        credentialsEnc: Uint8Array.from([1, 2, 3]),
        keyVersion: 1,
      }),
      decrypt: jest.fn().mockReturnValue({ verifier: 'verifier' }),
    };
    tokens = {
      generateTokens: jest.fn().mockResolvedValue({
        accessToken: 'jwt-access',
        refreshToken: 'jwt-refresh',
      }),
    };
    users = {
      findById: jest.fn().mockResolvedValue(user),
      findByEmail: jest.fn().mockResolvedValue(null),
      findByUsername: jest.fn().mockResolvedValue(null),
    };
    service = new OidcService(
      prisma as unknown as PrismaService,
      providerService as unknown as never,
      client as unknown as OidcClient,
      crypto as unknown as ConnectionCryptoService,
      tokens as unknown as TokenService,
      users as unknown as UsersService,
      'link-secret',
    );
  });

  it('builds a PKCE authorize URL and stores a single-use state', async () => {
    const result = await service.authorize('epitech', provider.redirectUri);
    const url = new URL(result.url);
    expect(url.searchParams.get('nonce')).toBe(result.state);
    expect(url.searchParams.get('state')).toBe(result.state);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(prisma.oAuthState).toBeDefined();
    expect(
      (prisma.oAuthState as { create: jest.Mock }).create,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          purpose: 'login',
          target: 'epitech',
          redirectUri: provider.redirectUri,
        }),
      }),
    );
  });

  it('refuses an unregistered redirect URI', async () => {
    providerService.assertRedirectUri.mockImplementation(() => {
      throw new Error('Redirect URI is not allowed');
    });
    await expect(
      service.authorize('epitech', 'https://evil.example.com/cb'),
    ).rejects.toThrow(OidcBadRequestError);
  });

  it('signs in a known identity and consumes the state', async () => {
    (
      prisma.userIdentity as { findUnique: jest.Mock }
    ).findUnique.mockResolvedValue({
      user,
    });
    const result = await service.callback('code-1', 'state-1');
    expect(result).toEqual({
      kind: 'success',
      user,
      tokens: { accessToken: 'jwt-access', refreshToken: 'jwt-refresh' },
    });
    expect(tokens.generateTokens).toHaveBeenCalledWith(user);
  });

  it('refuses a replayed state', async () => {
    (
      prisma.oAuthState as { deleteMany: jest.Mock }
    ).deleteMany.mockResolvedValue({
      count: 0,
    });
    await expect(service.callback('code-1', 'state-1')).rejects.toThrow(
      OidcUnauthorizedError,
    );
  });

  it('never links an existing local account automatically', async () => {
    users.findByEmail.mockResolvedValue(user);
    await expect(service.callback('code-1', 'state-1')).rejects.toBeInstanceOf(
      OidcLinkRequiredError,
    );
  });

  it('creates an OIDC-only account when the email is not registered', async () => {
    users.findByEmail.mockResolvedValue(null);
    const result = await service.callback('code-1', 'state-1');
    expect(result.kind).toBe('success');
    expect(prisma.user).toBeDefined();
    expect((prisma.user as { create: jest.Mock }).create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'user@example.com',
          passwordHash: null,
          status: 'active',
        }),
      }),
    );
  });

  it('links a pending identity only to the account with the same email', async () => {
    const linkToken = createLinkToken(
      { provider: 'epitech', sub: 'provider-subject', email: user.email },
      'link-secret',
      Date.now(),
    );
    await expect(service.link(user.id, linkToken)).resolves.toEqual({
      provider: 'epitech',
    });

    const otherToken = createLinkToken(
      { provider: 'epitech', sub: 'other', email: 'other@example.com' },
      'link-secret',
      Date.now(),
    );
    await expect(service.link(user.id, otherToken)).rejects.toThrow(
      OidcBadRequestError,
    );
  });

  it('refuses to unlink the last identity when there is no password', async () => {
    (prisma.userIdentity as { findMany: jest.Mock }).findMany.mockResolvedValue(
      [{ id: 'identity-1' }],
    );
    await expect(service.unlink(user.id, 'epitech')).rejects.toThrow(
      OidcBadRequestError,
    );
  });
});
