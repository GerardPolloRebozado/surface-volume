import { ActionError, type AppCredential } from '../../workflow';
import { refreshTwitch, verifyTwitch } from './twitch.client';

const credential: AppCredential = {
  id: 'conn',
  userId: 'user',
  appId: 'twitch',
  displayName: 'ada',
  status: 'active',
  credentials: { accessToken: 'access', refreshToken: 'refresh' },
};

const ALL_SCOPES = [
  'channel:manage:broadcast',
  'moderator:read:followers',
  'user:write:chat',
];

function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function validation(overrides: Record<string, unknown> = {}) {
  return {
    client_id: 'twitch-client',
    login: 'ada',
    user_id: '141981764',
    scopes: ALL_SCOPES,
    expires_in: 14_400,
    ...overrides,
  };
}

async function failure(promise: Promise<unknown>): Promise<ActionError> {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ActionError);
  return error as ActionError;
}

describe('twitch verify', () => {
  const originalFetch = global.fetch;
  const env = { ...process.env };

  beforeEach(() => {
    process.env.TWITCH_CLIENT_ID = 'twitch-client';
    process.env.TWITCH_CLIENT_SECRET = 'twitch-secret';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...env };
  });

  it('maps the validated token to the account identity', async () => {
    const before = Date.now();
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      expect(String(input)).toBe('https://id.twitch.tv/oauth2/validate');
      expect(init?.headers).toEqual({ Authorization: 'OAuth access' });
      return json(validation());
    }) as typeof fetch;

    const identity = await verifyTwitch({ accessToken: 'access' });

    expect(identity.externalAccountId).toBe('141981764');
    expect(identity.displayName).toBe('ada');
    expect(identity.scopes).toEqual(ALL_SCOPES);
    expect(identity.expiresAt!.getTime()).toBeGreaterThanOrEqual(
      before + 14_400_000,
    );
  });

  it('expires the credential on 401', async () => {
    global.fetch = jest.fn(async () =>
      json({ status: 401, message: 'invalid access token' }, 401),
    ) as typeof fetch;

    const error = await failure(verifyTwitch({ accessToken: 'access' }));
    expect(error.kind).toBe('auth_expired');
  });

  it('does not expire the credential on 403', async () => {
    global.fetch = jest.fn(async () => json({}, 403)) as typeof fetch;

    const error = await failure(verifyTwitch({ accessToken: 'access' }));
    expect(error.kind).toBe('fatal');
  });

  it('reports a rate limit with the reset delay', async () => {
    const reset = Math.ceil(Date.now() / 1000) + 30;
    global.fetch = jest.fn(async () =>
      json({}, 429, { 'ratelimit-reset': String(reset) }),
    ) as typeof fetch;

    const error = await failure(verifyTwitch({ accessToken: 'access' }));
    expect(error.kind).toBe('rate_limited');
    expect(error.retryAfterMs).toBeGreaterThan(0);
  });

  it('rejects a token issued for another application', async () => {
    global.fetch = jest.fn(async () =>
      json(validation({ client_id: 'someone-else' })),
    ) as typeof fetch;

    const error = await failure(verifyTwitch({ accessToken: 'access' }));
    expect(error.kind).toBe('fatal');
    expect(error.message).toContain('another application');
  });

  it('names the scopes the token is missing', async () => {
    global.fetch = jest.fn(async () =>
      json(validation({ scopes: ['user:write:chat'] })),
    ) as typeof fetch;

    const error = await failure(verifyTwitch({ accessToken: 'access' }));
    expect(error.message).toContain('channel:manage:broadcast');
    expect(error.message).toContain('moderator:read:followers');
    expect(error.message).not.toContain('user:write:chat');
  });

  it('fails as not configured without a client id', async () => {
    delete process.env.TWITCH_CLIENT_ID;
    global.fetch = jest.fn() as typeof fetch;

    const error = await failure(verifyTwitch({ accessToken: 'access' }));
    expect(error.kind).toBe('fatal');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('twitch refresh', () => {
  const originalFetch = global.fetch;
  const env = { ...process.env };

  beforeEach(() => {
    process.env.TWITCH_CLIENT_ID = 'twitch-client';
    process.env.TWITCH_CLIENT_SECRET = 'twitch-secret';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...env };
  });

  it('exchanges the refresh token and keeps the rotated one', async () => {
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      expect(String(input)).toBe('https://id.twitch.tv/oauth2/token');
      expect(init?.method).toBe('POST');
      const body = new URLSearchParams(String(init?.body));
      expect(body.get('grant_type')).toBe('refresh_token');
      expect(body.get('refresh_token')).toBe('refresh');
      expect(body.get('client_id')).toBe('twitch-client');
      expect(body.get('client_secret')).toBe('twitch-secret');
      return json({
        access_token: 'new-access',
        refresh_token: 'new-refresh',
        expires_in: 14_400,
      });
    }) as typeof fetch;

    const tokens = await refreshTwitch(credential);
    expect(tokens.accessToken).toBe('new-access');
    expect(tokens.refreshToken).toBe('new-refresh');
    expect(tokens.expiresAt).toBeGreaterThan(Date.now() + 14_000_000);
  });

  it('expires the credential when Twitch rejects the refresh token', async () => {
    global.fetch = jest.fn(async () =>
      json({ status: 400, message: 'Invalid refresh token' }, 400),
    ) as typeof fetch;

    const error = await failure(refreshTwitch(credential));
    expect(error.kind).toBe('auth_expired');
  });

  it('retries on a server error', async () => {
    global.fetch = jest.fn(async () => json({}, 503)) as typeof fetch;

    const error = await failure(refreshTwitch(credential));
    expect(error.kind).toBe('retryable');
  });

  it('fails as not configured without a client secret', async () => {
    delete process.env.TWITCH_CLIENT_SECRET;
    global.fetch = jest.fn() as typeof fetch;

    const error = await failure(refreshTwitch(credential));
    expect(error.kind).toBe('fatal');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
