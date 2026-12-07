import { ActionError } from '../../workflow';
import { json } from '../apps.testing-spec';
import { verifyGmail } from './gmail.client';

describe('gmail verify', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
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
});
