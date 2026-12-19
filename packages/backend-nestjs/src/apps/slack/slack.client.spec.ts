import { ActionError } from '../../workflow';
import { json } from '../gmail/gmail.testing-spec';
import { getUserName, slackFetch, verifySlack } from './slack.client';

const realFetch = global.fetch;

function mockFetch(response: Response) {
  const fn = jest.fn(async () => response);
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

afterEach(() => {
  global.fetch = realFetch;
});

describe('slack client', () => {
  it('verifies a bot token and uses app id + team id as the account id', async () => {
    const fetchMock = jest.fn(async (input: string | URL) => {
      const method = new URL(String(input)).pathname.replace('/api/', '');
      if (method === 'auth.test') {
        return json({
          ok: true,
          team_id: 'T1',
          team: 'Acme',
          user: 'bot',
          bot_id: 'B1',
        });
      }
      return json({ ok: true, bot: { app_id: 'A0APP1' } });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      verifySlack({ accessToken: 'xoxb-1', signingSecret: 'secret' }),
    ).resolves.toEqual({
      externalAccountId: 'A0APP1:T1',
      displayName: 'Acme (@bot)',
      scopes: [],
    });
    const calls = fetchMock.mock.calls as unknown as [URL, RequestInit][];
    expect(calls.map(([url]) => String(url))).toEqual([
      'https://slack.com/api/auth.test',
      'https://slack.com/api/bots.info?bot=B1',
    ]);
    expect((calls[0][1].headers as Record<string, string>).Authorization).toBe(
      'Bearer xoxb-1',
    );
  });

  it('requires the signing secret before calling Slack', async () => {
    const fetchMock = mockFetch(json({ ok: true }));
    await expect(
      verifySlack({ accessToken: 'xoxb-1', signingSecret: '  ' }),
    ).rejects.toThrow('Slack signing secret is required');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a user token', async () => {
    mockFetch(json({ ok: true, team_id: 'T1', user: 'ana' }));
    await expect(
      verifySlack({ accessToken: 'xoxp-1', signingSecret: 'secret' }),
    ).rejects.toThrow('Bot User OAuth Token');
  });

  it('rejects a missing token as auth_expired', async () => {
    await expect(
      verifySlack({ signingSecret: 'secret' }),
    ).rejects.toMatchObject({
      kind: 'auth_expired',
    });
  });

  it.each([
    ['invalid_auth', 'auth_expired'],
    ['token_revoked', 'auth_expired'],
    ['missing_scope', 'auth_expired'],
    ['ratelimited', 'rate_limited'],
    ['channel_not_found', 'fatal'],
  ])('maps ok:false error %s to %s', async (error, kind) => {
    mockFetch(json({ ok: false, error }));
    const failure = slackFetch('xoxb-1', 'auth.test');
    await expect(failure).rejects.toBeInstanceOf(ActionError);
    await expect(failure).rejects.toMatchObject({ kind });
  });

  it('maps HTTP 429 to rate_limited with Retry-After', async () => {
    mockFetch(json({ ok: false }, 429, { 'retry-after': '3' }));
    await expect(slackFetch('xoxb-1', 'auth.test')).rejects.toMatchObject({
      kind: 'rate_limited',
      retryAfterMs: 3000,
    });
  });

  it('maps HTTP 5xx to retryable', async () => {
    mockFetch(json({}, 503));
    await expect(slackFetch('xoxb-1', 'auth.test')).rejects.toMatchObject({
      kind: 'retryable',
    });
  });

  it('falls back to an empty user name when users.info fails', async () => {
    mockFetch(json({ ok: false, error: 'user_not_found' }));
    await expect(getUserName('xoxb-1', 'U1')).resolves.toBe('');
  });
});
