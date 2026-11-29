import { ActionError, type AppCredential } from '../../workflow';
import { refreshGmail, verifyGmail } from './gmail.client';

const credential: AppCredential = {
  id: 'conn',
  userId: 'user',
  appId: 'gmail',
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

describe('gmail verify and refresh', () => {
  const originalFetch = global.fetch;
  const env = { ...process.env };

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...env };
  });

  it('uses the profile email as the account id and reads the token lifetime', async () => {
    const urls: string[] = [];
    global.fetch = jest.fn(async (input: string | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.endsWith('/profile')) {
        return json({ emailAddress: 'ada@example.com' });
      }
      return json({
        scope:
          'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send',
        expires_in: 3600,
      });
    }) as typeof fetch;

    const before = Date.now();
    const identity = await verifyGmail({ accessToken: 'access' });
    expect(urls[0]).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/profile',
    );
    expect(urls[1]).toContain('https://oauth2.googleapis.com/tokeninfo');
    expect(identity.externalAccountId).toBe('ada@example.com');
    expect(identity.displayName).toBe('ada@example.com');
    expect(identity.scopes).toEqual([
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.send',
    ]);
    expect(identity.expiresAt?.getTime()).toBeGreaterThanOrEqual(
      before + 3600 * 1000,
    );
    expect(identity.expiresAt?.getTime()).toBeLessThanOrEqual(
      Date.now() + 3600 * 1000,
    );
  });

  it('rejects a profile call that Gmail answers with 401', async () => {
    global.fetch = jest.fn(async () =>
      json({ error: 'invalid' }, 401),
    ) as typeof fetch;
    const err = await verifyGmail({ accessToken: 'access' }).catch(
      (error) => error,
    );
    expect(err).toBeInstanceOf(ActionError);
    expect(err.kind).toBe('auth_expired');
  });

  it('exchanges the refresh token and keeps it when Google omits a new one', async () => {
    process.env.GOOGLE_CLIENT_ID = 'client';
    process.env.GOOGLE_CLIENT_SECRET = 'secret';
    let body = '';
    global.fetch = jest.fn(async (_input: string | URL, init?: RequestInit) => {
      body = String(init?.body ?? '');
      return json({ access_token: 'next-access', expires_in: 3600 });
    }) as typeof fetch;

    const before = Date.now();
    const tokens = await refreshGmail(credential);
    expect(body).toContain('grant_type=refresh_token');
    expect(body).toContain('refresh_token=refresh');
    expect(body).toContain('client_id=client');
    expect(tokens.accessToken).toBe('next-access');
    expect(tokens.refreshToken).toBe('refresh');
    expect(tokens.expiresAt).toBeGreaterThanOrEqual(before + 3600 * 1000);
  });

  it('fails refresh when the Google client is not configured', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    const err = await refreshGmail(credential).catch((error) => error);
    expect(err).toBeInstanceOf(ActionError);
    expect(err.kind).toBe('fatal');
  });
});
