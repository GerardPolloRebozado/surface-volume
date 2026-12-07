import { ActionError, type RunContext } from '../../workflow';
import { artistChoices, showChoices } from './spotify.choices';
import {
  listFollowedArtists,
  listSavedShows,
  MAX_LIBRARY_PAGES,
  spotifyGet,
} from './spotify.client';

const API = 'https://api.spotify.com/v1';

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function routes(table: Record<string, unknown>): {
  fetchMock: jest.Mock;
  urls: string[];
} {
  const urls: string[] = [];
  const fetchMock = jest.fn(async (input: string | URL) => {
    const url = String(input);
    urls.push(url);
    if (!(url in table)) throw new Error(`unexpected ${url}`);
    return json(table[url]);
  });
  return { fetchMock, urls };
}

function ctx(): RunContext {
  return {
    inputs: {},
    store: {
      get: async () => undefined,
      set: async () => undefined,
      delete: async () => undefined,
    },
    credential: {
      id: 'c1',
      userId: 'u1',
      appId: 'spotify',
      displayName: 'Ada',
      status: 'active',
      credentials: { accessToken: 'tok' },
    },
  } as unknown as RunContext;
}

describe('spotify library reads', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('follows the cursor pages of followed artists', async () => {
    const second = `${API}/me/following?type=artist&limit=50&after=a2`;
    const { fetchMock, urls } = routes({
      [`${API}/me/following?type=artist&limit=50`]: {
        artists: {
          items: [
            { id: 'a1', name: 'Björk' },
            { id: 'a2', name: 'Arca' },
          ],
          next: second,
        },
      },
      [second]: {
        artists: { items: [{ id: 'a3', name: 'Caribou' }], next: null },
      },
    });
    global.fetch = fetchMock as typeof fetch;

    const result = await listFollowedArtists('tok');
    expect(result.items.map((a) => a.id)).toEqual(['a1', 'a2', 'a3']);
    expect(result.complete).toBe(true);
    expect(urls).toHaveLength(2);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
  });

  it('stops at the page cap and reports the listing as incomplete', async () => {
    let calls = 0;
    global.fetch = jest.fn(async () => {
      calls += 1;
      return json({
        artists: {
          items: [{ id: `a${calls}` }],
          next: `${API}/me/following?type=artist&limit=50&after=a${calls}`,
        },
      });
    }) as typeof fetch;

    const result = await listFollowedArtists('tok');
    expect(calls).toBe(MAX_LIBRARY_PAGES);
    expect(result.complete).toBe(false);
  });

  it('refuses a next page outside the Spotify API', async () => {
    global.fetch = jest.fn(async () =>
      json({ artists: { items: [], next: 'https://evil.example/steal' } }),
    ) as typeof fetch;
    const err = await listFollowedArtists('tok').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ActionError);
    expect((err as ActionError).kind).toBe('fatal');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('unwraps saved shows and skips entries without an id', async () => {
    global.fetch = routes({
      [`${API}/me/shows?limit=50`]: {
        items: [{ show: { id: 's1', name: 'Radiolab' } }, { show: null }],
        next: null,
      },
    }).fetchMock as typeof fetch;
    const result = await listSavedShows('tok');
    expect(result.items).toEqual([{ id: 's1', name: 'Radiolab' }]);
  });

  it('builds sorted artist and show choices from the connection', async () => {
    global.fetch = routes({
      [`${API}/me/following?type=artist&limit=50`]: {
        artists: {
          items: [
            { id: 'a1', name: 'Caribou' },
            { id: 'a2' },
            { id: 'a3', name: 'Arca' },
          ],
          next: null,
        },
      },
      [`${API}/me/shows?limit=50`]: {
        items: [
          { show: { id: 's2', name: 'Zero' } },
          { show: { id: 's1', name: 'Acquired' } },
        ],
        next: null,
      },
    }).fetchMock as typeof fetch;

    await expect(artistChoices(ctx())).resolves.toEqual([
      { value: 'a2', label: 'a2' },
      { value: 'a3', label: 'Arca' },
      { value: 'a1', label: 'Caribou' },
    ]);
    await expect(showChoices(ctx())).resolves.toEqual([
      { value: 's1', label: 'Acquired' },
      { value: 's2', label: 'Zero' },
    ]);
  });
});

describe('spotify 403 classification', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  async function kindFor(message: string): Promise<string> {
    global.fetch = jest.fn(async () =>
      json({ error: { status: 403, message } }, 403),
    ) as typeof fetch;
    const err = await spotifyGet('tok', '/me').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ActionError);
    return (err as ActionError).kind;
  }

  it('treats a missing scope as a dead grant', async () => {
    await expect(kindFor('Insufficient client scope')).resolves.toBe(
      'auth_expired',
    );
  });

  it('treats a user missing from the dev-mode allowlist as a dead grant', async () => {
    await expect(
      kindFor(
        'Check settings on developer.spotify.com/dashboard, the user may not be registered.',
      ),
    ).resolves.toBe('auth_expired');
  });

  it('does not disable the connection for any other 403', async () => {
    await expect(kindFor('Forbidden')).resolves.toBe('fatal');
  });

  it('does not disable the connection for a 403 without a body', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 403,
      headers: { get: () => null },
      text: async () => '',
    })) as unknown as typeof fetch;
    const err = await spotifyGet('tok', '/me').catch((e: unknown) => e);
    expect((err as ActionError).kind).toBe('fatal');
  });
});
