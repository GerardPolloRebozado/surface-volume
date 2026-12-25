import { ActionError } from '../../workflow';
import {
  bearerAcceptHeaders,
  bearerJsonHeaders,
  requireAccessToken,
  retryAfterMs,
} from './http';

function headers(values: Record<string, string>): Response {
  return {
    headers: { get: (name: string) => values[name.toLowerCase()] ?? null },
  } as unknown as Response;
}

describe('shared http helpers', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reads a bearer token or fails as auth_expired', () => {
    expect(requireAccessToken({ accessToken: 'tok' }, 'Gmail')).toBe('tok');
    expect(() => requireAccessToken({}, 'Gmail')).toThrow(
      expect.objectContaining({
        message: 'Missing Gmail access token',
        kind: 'auth_expired',
      }),
    );
    expect(() => requireAccessToken(undefined, 'Gmail')).toThrow(ActionError);
  });

  it.each(['', 1, null, {}, []])(
    'rejects a non-string token %p as auth_expired',
    (accessToken) => {
      expect(() => requireAccessToken({ accessToken }, 'Slack')).toThrow(
        expect.objectContaining({
          message: 'Missing Slack access token',
          kind: 'auth_expired',
        }),
      );
    },
  );

  it('keeps a whitespace-only token, which the provider will reject', () => {
    expect(requireAccessToken({ accessToken: '   ' }, 'Gmail')).toBe('   ');
  });

  it('builds JSON write headers from the GET headers', () => {
    expect(bearerAcceptHeaders('tok')).toEqual({
      Authorization: 'Bearer tok',
      Accept: 'application/json',
    });
    expect(bearerJsonHeaders('tok')).toEqual({
      Authorization: 'Bearer tok',
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
  });

  it('prefers Retry-After over ratelimit-reset', () => {
    expect(
      retryAfterMs(
        headers({ 'retry-after': '2', 'ratelimit-reset': '9999999999' }),
      ),
    ).toBe(2000);
  });

  it('falls back to ratelimit-reset unix seconds', () => {
    const now = 1_800_000_000_000;
    jest.spyOn(Date, 'now').mockReturnValue(now);
    expect(
      retryAfterMs(headers({ 'ratelimit-reset': String(now / 1000 + 5) })),
    ).toBe(5000);
  });

  it.each(['0', '-1', 'nope', ''])(
    'ignores a non-positive Retry-After of %p',
    (retryAfter) => {
      expect(
        retryAfterMs(headers({ 'retry-after': retryAfter })),
      ).toBeUndefined();
    },
  );

  it('ignores a ratelimit-reset that is already in the past', () => {
    const now = 1_800_000_000_000;
    jest.spyOn(Date, 'now').mockReturnValue(now);
    expect(
      retryAfterMs(headers({ 'ratelimit-reset': String(now / 1000 - 1) })),
    ).toBeUndefined();
  });

  it('returns nothing when neither rate-limit header is present', () => {
    expect(retryAfterMs(headers({}))).toBeUndefined();
  });
});
