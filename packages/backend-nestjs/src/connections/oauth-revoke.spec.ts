import { revokeProviderToken } from './oauth-revoke';

function fetchOk(capture: { url?: string; init?: RequestInit }) {
  return jest.fn(async (url: string, init?: RequestInit) => {
    capture.url = url;
    capture.init = init;
    return { ok: true } as Response;
  }) as never;
}

describe('revokeProviderToken', () => {
  it('revokes Google tokens with the refresh token preferred', async () => {
    const capture: { url?: string; init?: RequestInit } = {};
    const ok = await revokeProviderToken(
      'gmail',
      { accessToken: 'a1', refreshToken: 'r1' },
      { fetchFn: fetchOk(capture) },
    );
    expect(ok).toBe(true);
    expect(capture.url).toBe('https://oauth2.googleapis.com/revoke');
    expect(String(capture.init?.body)).toContain('token=r1');
  });

  it('revokes Spotify tokens with Basic client authentication', async () => {
    const capture: { url?: string; init?: RequestInit } = {};
    const ok = await revokeProviderToken(
      'spotify',
      { accessToken: 'a1' },
      {
        fetchFn: fetchOk(capture),
        env: { SPOTIFY_CLIENT_ID: 'cid', SPOTIFY_CLIENT_SECRET: 'secret' },
      },
    );
    expect(ok).toBe(true);
    expect(capture.url).toBe('https://accounts.spotify.com/api/token/revoke');
    const headers = capture.init?.headers as Record<string, string>;
    expect(headers.authorization).toBe(
      `Basic ${Buffer.from('cid:secret').toString('base64')}`,
    );
  });

  it('skips Spotify without client credentials and never calls the provider', async () => {
    const fetchFn = jest.fn(async () => ({ ok: true }) as Response);
    await expect(
      revokeProviderToken(
        'spotify',
        { accessToken: 'a1' },
        { fetchFn: fetchFn as never, env: {} },
      ),
    ).resolves.toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('revokes Twitch tokens with the client id', async () => {
    const capture: { url?: string; init?: RequestInit } = {};
    const ok = await revokeProviderToken(
      'twitch',
      { accessToken: 'a1' },
      { fetchFn: fetchOk(capture), env: { TWITCH_CLIENT_ID: 'cid' } },
    );
    expect(ok).toBe(true);
    expect(capture.url).toBe('https://id.twitch.tv/oauth2/revoke');
    expect(String(capture.init?.body)).toContain('client_id=cid');
  });

  it('reports unsupported providers and provider failures as false', async () => {
    await expect(
      revokeProviderToken('notion', { accessToken: 'a1' }),
    ).resolves.toBe(false);
    const failing = jest.fn(async () => {
      throw new Error('network down');
    });
    await expect(
      revokeProviderToken(
        'gmail',
        { accessToken: 'a1' },
        { fetchFn: failing as never },
      ),
    ).resolves.toBe(false);
    await expect(
      revokeProviderToken('gmail', {}, { fetchFn: failing as never }),
    ).resolves.toBe(false);
  });
});
