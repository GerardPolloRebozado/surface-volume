import { UnprocessableEntityException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { json } from '../apps/apps.testing-spec';
import { ConnectionCryptoService } from './connection-crypto.service';
import { ConnectionsService } from './connections.service';
import { OAuthConnectService } from './oauth-connect.service';

jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

const KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

interface StateRow {
  state: string;
  userId: string | null;
  purpose: string;
  target: string;
  codeVerifierEnc: Uint8Array | null;
  keyVersion: number | null;
  redirectUri: string;
  expiresAt: Date;
}

interface ConnRow {
  id: string;
  userId: string;
  appId: string;
  displayName: string;
  externalAccountId: string;
  authType: string;
  credentialsEnc: Uint8Array;
  keyVersion: number;
  scopes: string[];
  expiresAt: Date | null;
  status: string;
  lastError: string | null;
  lastRefreshedAt: Date | null;
  disabledByAdminAt: Date | null;
}

function memory() {
  const states = new Map<string, StateRow>();
  const connections = new Map<string, ConnRow>();
  const oAuthState = {
    create: async ({ data }: { data: StateRow }) => {
      states.set(data.state, data);
      return data;
    },
    findUnique: async ({ where }: { where: { state: string } }) =>
      states.get(where.state) ?? null,
    deleteMany: async ({
      where,
    }: {
      where: { state: string; expiresAt?: { gt: Date } };
    }) => {
      const row = states.get(where.state);
      if (!row) return { count: 0 };
      const cutoff = where.expiresAt?.gt;
      if (cutoff && !(row.expiresAt > cutoff)) return { count: 0 };
      states.delete(where.state);
      return { count: 1 };
    },
  };
  const connection = {
    findFirst: async ({
      where,
    }: {
      where: { userId: string; appId: string; externalAccountId: string };
    }) =>
      [...connections.values()].find(
        (row) =>
          row.userId === where.userId &&
          row.appId === where.appId &&
          row.externalAccountId === where.externalAccountId,
      ) ?? null,
    create: async ({
      data,
    }: {
      data: Omit<ConnRow, 'id'> & { id?: string };
    }) => {
      const row: ConnRow = {
        disabledByAdminAt: null,
        lastError: null,
        lastRefreshedAt: null,
        expiresAt: null,
        scopes: [],
        ...data,
        id: data.id ?? `conn-${connections.size + 1}`,
      };
      connections.set(row.id, row);
      return row;
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<ConnRow>;
    }) => {
      const row = connections.get(where.id);
      if (!row) throw new Error(`missing connection ${where.id}`);
      Object.assign(row, data);
      return row;
    },
  };
  const prisma = {
    oAuthState,
    connection,
    $transaction: async <T>(fn: (tx: typeof prisma) => Promise<T>) =>
      fn(prisma),
  };
  return { prisma, states, connections };
}

function serviceFor(store: ReturnType<typeof memory>) {
  const crypto = new ConnectionCryptoService();
  const custom = { owns: async () => true };
  const connections = new ConnectionsService(
    store.prisma as never,
    crypto,
    custom as never,
  );
  const entries: Array<{
    actorId: string;
    actorType: string;
    action: string;
    targetType: string;
    targetId: string;
    metadata: { appId: string };
  }> = [];
  const audit = {
    record: async (entry: (typeof entries)[number]) => {
      entries.push(entry);
      return {};
    },
  };
  const service = new OAuthConnectService(
    store.prisma as never,
    crypto,
    connections,
    custom as never,
    audit as never,
  );
  return { service, crypto, entries };
}

describe('OAuth connect', () => {
  const originalFetch = global.fetch;
  const env = { ...process.env };

  beforeEach(() => {
    process.env.CONNECTION_KEY = KEY;
    process.env.CONNECTION_KEY_VERSION = '1';
    process.env.APP_URL = 'http://localhost:8080';
    process.env.WEB_URL = 'http://localhost:4321';
    process.env.GOOGLE_CLIENT_ID = 'google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret';
    process.env.SPOTIFY_CLIENT_ID = 'spotify-client-id';
    process.env.SPOTIFY_CLIENT_SECRET = 'spotify-client-secret';
    process.env.TWITCH_CLIENT_ID = 'twitch-client-id';
    process.env.TWITCH_CLIENT_SECRET = 'twitch-client-secret';
    process.env.NOTION_CLIENT_ID = 'notion-client-id';
    process.env.NOTION_CLIENT_SECRET = 'notion-client-secret';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...env };
  });

  it('builds a Google authorize URL with PKCE, offline access and consent', async () => {
    const store = memory();
    const { service, crypto } = serviceFor(store);

    const { url } = await service.authorize('user-1', 'gmail', 'web');
    const parsed = new URL(url);

    expect(parsed.origin + parsed.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    expect(parsed.searchParams.get('access_type')).toBe('offline');
    expect(parsed.searchParams.get('prompt')).toBe('consent');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('client_id')).toBe('google-client-id');
    expect(parsed.searchParams.get('redirect_uri')).toBe(
      'http://localhost:8080/connections/oauth/callback',
    );
    expect(parsed.searchParams.get('scope')).toContain('gmail.readonly');
    expect(parsed.searchParams.get('scope')).toContain('gmail.send');
    expect(url).not.toContain('google-client-secret');

    const state = parsed.searchParams.get('state');
    const row = state ? store.states.get(state) : undefined;
    expect(row?.purpose).toBe('connect');
    expect(row?.userId).toBe('user-1');
    expect(row?.codeVerifierEnc).toBeTruthy();
    const decrypted = crypto.decrypt(row!.codeVerifierEnc!) as {
      verifier?: string;
    };
    expect(parsed.searchParams.get('code_challenge')).toBe(
      createHash('sha256')
        .update(decrypted.verifier ?? '')
        .digest('base64url'),
    );
  });

  it('asks Calendar for its own scopes on the shared Google client', async () => {
    const { service } = serviceFor(memory());
    const { url } = await service.authorize('user-1', 'calendar', 'web');
    const scope = new URL(url).searchParams.get('scope');
    expect(scope).toContain('calendar.readonly');
    expect(scope).not.toContain('gmail');
    expect(new URL(url).searchParams.get('client_id')).toBe('google-client-id');
  });

  it('sends Notion owner=user and no PKCE, and Twitch no PKCE', async () => {
    const { service } = serviceFor(memory());

    const notion = new URL(
      (await service.authorize('user-1', 'notion', 'web')).url,
    );
    expect(notion.searchParams.get('owner')).toBe('user');
    expect(notion.searchParams.get('code_challenge')).toBeNull();
    expect(notion.searchParams.get('scope')).toBeNull();
    expect(notion.toString()).not.toContain('notion-client-secret');

    const twitch = new URL(
      (await service.authorize('user-1', 'twitch', 'web')).url,
    );
    expect(twitch.searchParams.get('code_challenge')).toBeNull();
    expect(twitch.searchParams.get('client_id')).toBe('twitch-client-id');
    expect(twitch.toString()).not.toContain('twitch-client-secret');
  });

  it('refuses to start when the OAuth client is missing or the app is not oauth2', async () => {
    const store = memory();
    const { service } = serviceFor(store);
    delete process.env.GOOGLE_CLIENT_ID;

    await expect(
      service.authorize('user-1', 'gmail', 'web'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(service.authorize('user-1', 'gmail', 'web')).rejects.toThrow(
      'Google OAuth client is not configured',
    );
    await expect(
      service.authorize('user-1', 'mastodon', 'web'),
    ).rejects.toThrow('Mastodon does not use OAuth');
    expect(store.states.size).toBe(0);
  });

  it('exchanges the code, upserts the tokens, and redirects without them', async () => {
    const store = memory();
    const { service, crypto, entries } = serviceFor(store);
    const bodies: string[] = [];
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const body = String(init?.body ?? '');
      if (url === 'https://oauth2.googleapis.com/token') {
        bodies.push(body);
        const code = new URLSearchParams(body).get('code');
        return json({
          access_token: `access-${code}`,
          refresh_token: `refresh-${code}`,
          expires_in: 3600,
        });
      }
      if (url.includes('gmail.googleapis.com')) {
        return json({ emailAddress: 'ada@example.com' });
      }
      if (url.includes('oauth2.googleapis.com/tokeninfo')) {
        return json({
          scope: 'https://www.googleapis.com/auth/gmail.readonly',
          expires_in: 3000,
        });
      }
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;

    const first = new URL(
      (await service.authorize('user-1', 'gmail', 'web')).url,
    );
    const second = new URL(
      (await service.authorize('user-1', 'gmail', 'web')).url,
    );
    const done = await service.callback({
      code: 'code-one',
      state: first.searchParams.get('state') ?? '',
    });
    const again = await service.callback({
      code: 'code-two',
      state: second.searchParams.get('state') ?? '',
    });

    expect(store.connections.size).toBe(1);
    const row = [...store.connections.values()][0];
    expect(
      crypto.decryptForConnection(
        {
          userId: row.userId,
          appId: row.appId,
          externalAccountId: row.externalAccountId,
        },
        row.credentialsEnc,
      ),
    ).toEqual({
      accessToken: 'access-code-two',
      refreshToken: 'refresh-code-two',
    });
    expect(row.externalAccountId).toBe('ada@example.com');
    expect(row.status).toBe('active');
    expect(bodies[0]).toContain('code_verifier=');
    expect(bodies[0]).toContain('client_id=google-client-id');
    expect(done.location).toBe(
      'http://localhost:4321/services?connected=gmail',
    );
    expect(again.location).not.toContain('access-');
    expect(again.location).not.toContain('refresh-');
    expect(again.location).not.toContain('code-two');
    expect(entries).toEqual([
      {
        actorId: 'user-1',
        actorType: 'user',
        action: 'connection.grant',
        targetType: 'connection',
        targetId: row.id,
        metadata: { appId: 'gmail' },
      },
      {
        actorId: 'user-1',
        actorType: 'user',
        action: 'connection.grant',
        targetType: 'connection',
        targetId: row.id,
        metadata: { appId: 'gmail' },
      },
    ]);
    expect(JSON.stringify(entries)).not.toContain('access-');
  });

  it('does not exchange a replayed or expired state', async () => {
    const store = memory();
    const { service } = serviceFor(store);
    let tokenCalls = 0;
    global.fetch = jest.fn(async (input: string | URL) => {
      const url = String(input);
      if (url === 'https://oauth2.googleapis.com/token') {
        tokenCalls += 1;
        return json({
          access_token: 'access-once',
          refresh_token: 'refresh-once',
          expires_in: 3600,
        });
      }
      if (url.includes('gmail.googleapis.com')) {
        return json({ emailAddress: 'ada@example.com' });
      }
      if (url.includes('tokeninfo')) return json({ scope: '', expires_in: 10 });
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;

    const started = new URL(
      (await service.authorize('user-1', 'gmail', 'web')).url,
    );
    const state = started.searchParams.get('state') ?? '';
    await service.callback({ code: 'once', state });
    const replay = await service.callback({ code: 'once', state });
    expect(replay.location).toContain('reason=expired');
    expect(tokenCalls).toBe(1);

    const expired = new URL(
      (await service.authorize('user-1', 'gmail', 'web')).url,
    );
    const expiredState = expired.searchParams.get('state') ?? '';
    const row = store.states.get(expiredState);
    if (row) row.expiresAt = new Date(Date.now() - 1000);
    const late = await service.callback({ code: 'late', state: expiredState });
    expect(late.location).toContain('reason=expired');
    expect(tokenCalls).toBe(1);
    expect(late.location).not.toContain('access-once');
  });

  it('sends an expired mobile attempt back to the app', async () => {
    const store = memory();
    const { service } = serviceFor(store);
    global.fetch = jest.fn(() => {
      throw new Error('fetch should not run');
    }) as typeof fetch;

    const started = new URL(
      (await service.authorize('user-1', 'gmail', 'mobile')).url,
    );
    const state = started.searchParams.get('state') ?? '';
    const row = store.states.get(state);
    if (row) row.expiresAt = new Date(Date.now() - 1000);
    const late = await service.callback({ code: 'late', state });
    const back = new URL(late.location);
    expect(back.protocol).toBe('surfacevolume:');
    expect(back.searchParams.get('app')).toBe('gmail');
    expect(back.searchParams.get('status')).toBe('error');
    expect(back.searchParams.get('reason')).toBe('expired');
    expect(late.location).not.toContain('late');
  });

  it('redirects a denial without calling the token endpoint', async () => {
    const store = memory();
    const { service } = serviceFor(store);
    global.fetch = jest.fn(() => {
      throw new Error('fetch should not run');
    }) as typeof fetch;
    const started = new URL(
      (await service.authorize('user-1', 'gmail', 'mobile')).url,
    );
    const result = await service.callback({
      state: started.searchParams.get('state') ?? '',
      error: 'access_denied',
    });
    const back = new URL(result.location);
    expect(back.protocol).toBe('surfacevolume:');
    expect(back.host).toBe('connections');
    expect(back.pathname).toBe('/callback');
    expect(back.searchParams.get('status')).toBe('error');
    expect(back.searchParams.get('reason')).toBe('denied');
    expect(back.searchParams.get('app')).toBe('gmail');
    expect(store.states.size).toBe(0);
    expect(store.connections.size).toBe(0);
  });

  it('exchanges Notion with HTTP Basic and stores only the access token', async () => {
    const store = memory();
    const { service, crypto } = serviceFor(store);
    let authorization = '';
    let body = '';
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://api.notion.com/v1/oauth/token') {
        authorization = String(
          (init?.headers as Record<string, string> | undefined)
            ?.Authorization ?? '',
        );
        body = String(init?.body ?? '');
        return json({ access_token: 'notion-access' });
      }
      if (url === 'https://api.notion.com/v1/users/me') {
        return json({
          id: 'bot-1',
          name: 'Notion',
          bot: { workspace_name: 'Ada wiki' },
        });
      }
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;

    const started = new URL(
      (await service.authorize('user-1', 'notion', 'web')).url,
    );
    const result = await service.callback({
      code: 'notion-code',
      state: started.searchParams.get('state') ?? '',
    });

    expect(authorization.startsWith('Basic ')).toBe(true);
    expect(
      Buffer.from(authorization.slice('Basic '.length), 'base64').toString(
        'utf8',
      ),
    ).toBe('notion-client-id:notion-client-secret');
    expect(body).not.toContain('client_secret');
    expect(body).not.toContain('code_verifier');
    expect(JSON.parse(body)).toMatchObject({
      grant_type: 'authorization_code',
      code: 'notion-code',
    });
    const row = [...store.connections.values()][0];
    expect(
      crypto.decryptForConnection(
        {
          userId: row.userId,
          appId: row.appId,
          externalAccountId: row.externalAccountId,
        },
        row.credentialsEnc,
      ),
    ).toEqual({
      accessToken: 'notion-access',
    });
    expect(row.externalAccountId).toBe('bot-1');
    expect(row.displayName).toBe('Ada wiki');
    expect(result.location).toBe(
      'http://localhost:4321/services?connected=notion',
    );
    expect(result.location).not.toContain('notion-access');
    expect(result.location).not.toContain('notion-code');
  });

  it('does not store a connection when Notion rejects the token', async () => {
    const store = memory();
    const { service } = serviceFor(store);
    global.fetch = jest.fn(async (input: string | URL) => {
      const url = String(input);
      if (url === 'https://api.notion.com/v1/oauth/token') {
        return json({ access_token: 'notion-access' });
      }
      return json({ message: 'provider-says-nope' }, 401);
    }) as typeof fetch;

    const started = new URL(
      (await service.authorize('user-1', 'notion', 'web')).url,
    );
    const result = await service.callback({
      code: 'notion-code',
      state: started.searchParams.get('state') ?? '',
    });
    expect(store.connections.size).toBe(0);
    expect(result.location).toContain('reason=exchange_failed');
    expect(result.location).not.toContain('notion-access');
    expect(result.location).not.toContain('provider-says-nope');
    expect(result.location).not.toContain('notion-code');
  });

  it('exchanges a Spotify code with PKCE and without the client secret', async () => {
    const store = memory();
    const { service, crypto } = serviceFor(store);
    let body = '';
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://accounts.spotify.com/api/token') {
        body = String(init?.body ?? '');
        return json({
          access_token: 'spotify-access',
          refresh_token: 'spotify-refresh',
          expires_in: 3600,
        });
      }
      if (url === 'https://api.spotify.com/v1/me') {
        return json({ id: 'user-9', display_name: 'Ada' });
      }
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;

    const started = new URL(
      (await service.authorize('user-1', 'spotify', 'web')).url,
    );
    const result = await service.callback({
      code: 'spotify-code',
      state: started.searchParams.get('state') ?? '',
    });

    expect(body).toContain('code_verifier=');
    expect(body).toContain('client_id=spotify-client-id');
    expect(body).not.toContain('client_secret');
    const row = [...store.connections.values()][0];
    expect(
      crypto.decryptForConnection(
        {
          userId: row.userId,
          appId: row.appId,
          externalAccountId: row.externalAccountId,
        },
        row.credentialsEnc,
      ),
    ).toEqual({
      accessToken: 'spotify-access',
      refreshToken: 'spotify-refresh',
    });
    expect(row.externalAccountId).toBe('user-9');
    expect(result.location).toBe(
      'http://localhost:4321/services?connected=spotify',
    );
    expect(result.location).not.toContain('spotify-access');
    expect(result.location).not.toContain('spotify-code');
  });

  it('posts a Twitch code without a PKCE verifier', async () => {
    const store = memory();
    const { service, crypto } = serviceFor(store);
    let body = '';
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://id.twitch.tv/oauth2/token') {
        body = String(init?.body ?? '');
        return json({
          access_token: 'twitch-access',
          refresh_token: 'twitch-refresh',
          expires_in: 14000,
        });
      }
      if (url === 'https://id.twitch.tv/oauth2/validate') {
        return json({
          client_id: 'twitch-client-id',
          login: 'ada',
          user_id: '99',
          scopes: [
            'user:write:chat',
            'channel:manage:broadcast',
            'moderator:read:followers',
          ],
          expires_in: 14000,
        });
      }
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;

    const started = new URL(
      (await service.authorize('user-1', 'twitch', 'mobile')).url,
    );
    const result = await service.callback({
      code: 'twitch-code',
      state: started.searchParams.get('state') ?? '',
    });
    expect(body).not.toContain('code_verifier');
    expect(body).toContain('client_id=twitch-client-id');
    expect(body).toContain('client_secret=twitch-client-secret');
    const row = [...store.connections.values()][0];
    expect(
      crypto.decryptForConnection(
        {
          userId: row.userId,
          appId: row.appId,
          externalAccountId: row.externalAccountId,
        },
        row.credentialsEnc,
      ),
    ).toEqual({
      accessToken: 'twitch-access',
      refreshToken: 'twitch-refresh',
    });
    const back = new URL(result.location);
    expect(back.searchParams.get('status')).toBe('ok');
    expect(result.location).not.toContain('twitch-access');
    expect(result.location).not.toContain('twitch-code');
  });
});
