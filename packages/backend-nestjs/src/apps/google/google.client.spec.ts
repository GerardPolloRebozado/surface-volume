import { json } from '../apps.testing-spec';
import { collectPages, GoogleApiError, googleGet } from './google.client';

describe('google client', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('collects every page until there is no next token', async () => {
    const tokens: (string | undefined)[] = [];
    const pages: Record<string, { items: number[]; nextPageToken?: string }> = {
      first: { items: [1, 2], nextPageToken: 'p2' },
      p2: { items: [3] },
    };

    const result = await collectPages(5, async (pageToken) => {
      tokens.push(pageToken);
      return pages[pageToken ?? 'first'];
    });

    expect(result).toEqual({ items: [1, 2, 3], complete: true });
    expect(tokens).toEqual([undefined, 'p2']);
  });

  it('stops at the page cap and reports an incomplete listing', async () => {
    const result = await collectPages(2, async (pageToken) => ({
      items: [pageToken ?? 'first'],
      nextPageToken: 'more',
    }));

    expect(result).toEqual({ items: ['first', 'more'], complete: false });
  });

  it('maps 429 to rate_limited using Retry-After', async () => {
    global.fetch = jest.fn(async () =>
      json({ error: 'slow' }, 429, { 'retry-after': '7' }),
    ) as typeof fetch;

    const err = await googleGet(
      'Google Calendar',
      'https://x.test/',
      'tok',
    ).catch((error: unknown) => error);

    expect(err).toBeInstanceOf(GoogleApiError);
    expect((err as GoogleApiError).kind).toBe('rate_limited');
    expect((err as GoogleApiError).retryAfterMs).toBe(7000);
  });

  it('keeps the HTTP status on failures', async () => {
    global.fetch = jest.fn(async () =>
      json({ error: 'gone' }, 410),
    ) as typeof fetch;

    const err = await googleGet(
      'Google Calendar',
      'https://x.test/',
      'tok',
    ).catch((error: unknown) => error);

    expect(err).toBeInstanceOf(GoogleApiError);
    expect((err as GoogleApiError).status).toBe(410);
    expect((err as GoogleApiError).kind).toBe('fatal');
  });
});
