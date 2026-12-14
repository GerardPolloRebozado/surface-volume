import type { ActionError } from '../../workflow';
import { json } from '../apps.testing-spec';
import { scriptedFetch } from '../google/google.testing-spec';
import { verifyDrive } from './drive.client';

describe('drive verify', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('uses the Drive user email as the account id', async () => {
    const { fetchMock, urls } = scriptedFetch([
      json({ user: { emailAddress: 'ada@example.com' } }),
      json({
        scope: 'https://www.googleapis.com/auth/drive.readonly',
        expires_in: 3600,
      }),
    ]);
    global.fetch = fetchMock as typeof fetch;

    const identity = await verifyDrive({ accessToken: 'access' });

    expect(urls[0].pathname).toBe('/drive/v3/about');
    expect(urls[0].searchParams.get('fields')).toBe('user(emailAddress)');
    expect(identity.externalAccountId).toBe('ada@example.com');
    expect(identity.scopes).toEqual([
      'https://www.googleapis.com/auth/drive.readonly',
    ]);
  });

  it('rejects a dead token as auth_expired', async () => {
    const { fetchMock } = scriptedFetch([json({ error: 'invalid' }, 401)]);
    global.fetch = fetchMock as typeof fetch;

    const err = await verifyDrive({ accessToken: 'dead' }).catch(
      (error: unknown) => error,
    );

    expect((err as ActionError).kind).toBe('auth_expired');
  });
});
