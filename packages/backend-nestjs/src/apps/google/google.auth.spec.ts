import { ActionError, type AppCredential } from '../../workflow';
import { calendarApp } from '../calendar/calendar.app';
import { driveApp } from '../drive/drive.app';
import { gmailApp } from '../gmail/gmail.app';
import { json } from '../apps.testing-spec';
import {
  googleOAuth,
  refreshGoogleToken,
  verifyGoogleAccount,
} from './google.auth';
import { scriptedFetch } from './google.testing-spec';

const credential: AppCredential = {
  id: 'conn',
  userId: 'user',
  appId: 'calendar',
  displayName: 'Ada',
  status: 'active',
  credentials: { accessToken: 'access', refreshToken: 'refresh' },
};

describe('google auth', () => {
  const originalFetch = global.fetch;
  const env = { ...process.env };

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...env };
  });

  it.each([gmailApp, driveApp, calendarApp])(
    '$name uses the shared Google OAuth block with refresh and token fields',
    (app) => {
      const auth = app.auth;
      if (auth.type !== 'oauth2') throw new Error('expected oauth2');
      expect(auth.authorizeUrl).toBe(
        'https://accounts.google.com/o/oauth2/v2/auth',
      );
      expect(auth.tokenUrl).toBe('https://oauth2.googleapis.com/token');
      expect(auth.pkce).toBe(true);
      expect(typeof auth.refresh).toBe('function');
      expect(auth.fields?.map((f) => [f.key, f.secret])).toEqual([
        ['accessToken', true],
        ['refreshToken', true],
      ]);
      expect(typeof app.verify).toBe('function');
    },
  );

  it('names the scopes in the access token help', () => {
    const auth = googleOAuth('Demo', ['scope-a'], 'Needs scope-a.');
    if (auth.type !== 'oauth2') throw new Error('expected oauth2');
    expect(auth.fields?.[0].helpText).toBe(
      'Google OAuth access token. Needs scope-a. The token lasts about an hour.',
    );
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
    const tokens = await refreshGoogleToken(credential, 'Google Calendar');

    expect(body).toContain('grant_type=refresh_token');
    expect(body).toContain('refresh_token=refresh');
    expect(body).toContain('client_id=client');
    expect(tokens.accessToken).toBe('next-access');
    expect(tokens.refreshToken).toBe('refresh');
    expect(tokens.expiresAt).toBeGreaterThanOrEqual(before + 3600 * 1000);
  });

  it('maps a rejected refresh token to auth_expired', async () => {
    process.env.GOOGLE_CLIENT_ID = 'client';
    process.env.GOOGLE_CLIENT_SECRET = 'secret';
    global.fetch = jest.fn(async () =>
      json({ error: 'invalid_grant' }, 400),
    ) as typeof fetch;

    const err = await refreshGoogleToken(credential, 'Gmail').catch(
      (error: unknown) => error,
    );

    expect((err as ActionError).kind).toBe('auth_expired');
    expect((err as ActionError).message).toBe(
      'Gmail rejected the refresh token',
    );
  });

  it('fails refresh when the Google client is not configured', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    const err = await refreshGoogleToken(credential, 'Gmail').catch(
      (error: unknown) => error,
    );

    expect(err).toBeInstanceOf(ActionError);
    expect((err as ActionError).kind).toBe('fatal');
  });

  it('rejects a missing access token before calling Google', async () => {
    const readEmail = jest.fn();

    const err = await verifyGoogleAccount('Gmail', {}, readEmail).catch(
      (error: unknown) => error,
    );

    expect((err as ActionError).kind).toBe('auth_expired');
    expect(readEmail).not.toHaveBeenCalled();
  });

  it('fails when the provider returns no account email', async () => {
    const err = await verifyGoogleAccount(
      'Google Drive',
      { accessToken: 'access' },
      async () => undefined,
    ).catch((error: unknown) => error);

    expect((err as ActionError).kind).toBe('fatal');
  });

  it('reads the token scopes after the account email', async () => {
    const { fetchMock, urls } = scriptedFetch([
      json({ scope: 'a b', expires_in: 60 }),
    ]);
    global.fetch = fetchMock as typeof fetch;

    const identity = await verifyGoogleAccount(
      'Google Drive',
      { accessToken: 'access' },
      async () => 'ada@example.com',
    );

    expect(urls[0].origin + urls[0].pathname).toBe(
      'https://oauth2.googleapis.com/tokeninfo',
    );
    expect(identity).toMatchObject({
      externalAccountId: 'ada@example.com',
      displayName: 'ada@example.com',
      scopes: ['a', 'b'],
    });
  });
});
