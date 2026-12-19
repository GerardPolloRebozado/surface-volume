import { ActionError, type AppCredential } from '../../workflow';
import { refreshSpotify, verifySpotify } from './spotify.client';

const credential: AppCredential = {
  id: 'conn',
  userId: 'user',
  appId: 'spotify',
  displayName: 'Ada',
  status: 'active',
  credentials: { accessToken: 'access', refreshToken: 'refresh' },
};

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('spotify verify and refresh', () => {
  const originalFetch = global.fetch;
  const env = { ...process.env };

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...env };
  });

  it('uses the profile id as the account id', async () => {
    global.fetch = jest.fn(async (input: string | URL) => {
      const url = String(input);
      expect(url).toBe('https://api.spotify.com/v1/me');
      return json({ id: 'spotify-user', display_name: 'Ada Lovelace' });
    }) as typeof fetch;

    const identity = await verifySpotify({ accessToken: 'access' });
    expect(identity.externalAccountId).toBe('spotify-user');
    expect(identity.displayName).toBe('Ada Lovelace');
    expect(identity.scopes).toContain('playlist-modify-public');
  });

  it('rejects a profile call that Spotify answers with 401', async () => {
    global.fetch = jest.fn(async () =>
      json({ error: 'invalid' }, 401),
    ) as typeof fetch;
    const err = await verifySpotify({ accessToken: 'access' }).catch(
      (error) => error,
    );
    expect(err).toBeInstanceOf(ActionError);
    expect(err.kind).toBe('auth_expired');
  });

  it('exchanges the refresh token and keeps it when Spotify omits a new one', async () => {
    process.env.SPOTIFY_CLIENT_ID = 'client';
    process.env.SPOTIFY_CLIENT_SECRET = 'secret';
    let body = '';
    global.fetch = jest.fn(async (_input: string | URL, init?: RequestInit) => {
      body = String(init?.body ?? '');
      return json({ access_token: 'next-access', expires_in: 3600 });
    }) as typeof fetch;

    const before = Date.now();
    const tokens = await refreshSpotify(credential);
    expect(body).toContain('grant_type=refresh_token');
    expect(body).toContain('refresh_token=refresh');
    expect(body).toContain('client_id=client');
    expect(body).not.toContain('client_secret');
    expect(tokens.accessToken).toBe('next-access');
    expect(tokens.refreshToken).toBe('refresh');
    expect(tokens.expiresAt).toBeGreaterThanOrEqual(before + 3600 * 1000);
  });

  it('fails refresh when the Spotify client is not configured', async () => {
    delete process.env.SPOTIFY_CLIENT_ID;
    delete process.env.SPOTIFY_CLIENT_SECRET;
    const err = await refreshSpotify(credential).catch((error) => error);
    expect(err).toBeInstanceOf(ActionError);
    expect(err.kind).toBe('fatal');
  });
});
