import { ActionError, type RunContext } from '../../../workflow';
import { MemoryStore, json } from '../../gmail/gmail.testing-spec';
import type { SpotifyEpisode } from '../spotify.client';
import {
  EPISODES_KEY,
  MAX_SEEN_EPISODES,
  newPodcastEpisode as trigger,
} from './new-podcast-episode.trigger';

const NOW = new Date('2026-12-07T12:00:00.000Z');

function episode(
  id: string,
  releaseDate: string,
  precision = 'day',
): SpotifyEpisode {
  return {
    id,
    name: `Episode ${id}`,
    description: `About ${id}`,
    release_date: releaseDate,
    release_date_precision: precision,
    duration_ms: 1_800_000,
    external_urls: { spotify: `https://open.spotify.com/episode/${id}` },
  };
}

function fakeSpotify(shows: Record<string, (SpotifyEpisode | null)[]>) {
  const calls: string[] = [];
  const fetchMock = jest.fn(async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(`${url.pathname}${url.search}`);
    const episodes = /\/v1\/shows\/([^/]+)\/episodes$/.exec(url.pathname);
    if (episodes) return json({ items: shows[episodes[1]] ?? [], next: null });
    const show = /\/v1\/shows\/([^/]+)$/.exec(url.pathname);
    if (show) return json({ id: show[1], name: `Show ${show[1]}` });
    throw new Error(`unexpected ${url}`);
  });
  return { fetchMock, calls };
}

function makeCtx(store: MemoryStore, showId: unknown = 'show1'): RunContext {
  return {
    inputs: { show_id: showId },
    store,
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

describe('new_podcast_episode', () => {
  const realFetch = global.fetch;
  let shows: Record<string, (SpotifyEpisode | null)[]>;
  let spotify: ReturnType<typeof fakeSpotify>;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
    shows = {
      show1: [episode('e2', '2026-11-30'), episode('e1', '2026-11-23')],
      show2: [episode('x1', '2026-12-01')],
    };
    spotify = fakeSpotify(shows);
    global.fetch = spotify.fetchMock as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it('declares a 3 h polling trigger with the spec inputs and outputs', () => {
    expect(trigger.type).toBe('polling');
    expect(trigger.defaultIntervalSec).toBe(10_800);
    expect(trigger.inputFields.map((f) => f.key)).toEqual(['show_id']);
    expect(trigger.inputFields[0].dynamicChoices).toBeDefined();
    expect(trigger.outputFields.map((f) => f.key)).toEqual([
      'episode_id',
      'episode_name',
      'show_name',
      'description',
      'release_date',
      'duration_ms',
      'spotify_url',
    ]);
  });

  it('records the existing episodes on the first poll and fires nothing', async () => {
    const store = new MemoryStore();
    await expect(trigger.poll!(makeCtx(store))).resolves.toEqual([]);
    expect(store.data.get(EPISODES_KEY)).toEqual({
      showId: 'show1',
      ids: ['e2', 'e1'],
    });
    expect(spotify.calls).toEqual(['/v1/shows/show1/episodes?limit=20']);
  });

  it('fires once for a new episode with the show name', async () => {
    const store = new MemoryStore();
    const ctx = makeCtx(store);
    await trigger.poll!(ctx);
    shows.show1.unshift(episode('e3', '2026-12-07'));

    await expect(trigger.poll!(ctx)).resolves.toEqual([
      {
        id: 'e3',
        occurredAt: '2026-12-07T00:00:00.000Z',
        data: {
          episode_id: 'e3',
          episode_name: 'Episode e3',
          show_name: 'Show show1',
          description: 'About e3',
          release_date: '2026-12-07',
          duration_ms: 1_800_000,
          spotify_url: 'https://open.spotify.com/episode/e3',
        },
      },
    ]);
    expect(spotify.calls).toContain('/v1/shows/show1');
    await expect(trigger.poll!(ctx)).resolves.toEqual([]);
  });

  it('emits several new episodes oldest first and skips null items', async () => {
    const store = new MemoryStore();
    const ctx = makeCtx(store);
    await trigger.poll!(ctx);
    shows.show1.unshift(
      episode('e4', '2026-12-06'),
      null,
      episode('e3', '2026-12-03'),
    );

    const events = await trigger.poll!(ctx);
    expect(events.map((e) => e.id)).toEqual(['e3', 'e4']);
  });

  it('ignores an unseen episode older than the recency window or without a day', async () => {
    const store = new MemoryStore();
    const ctx = makeCtx(store);
    await trigger.poll!(ctx);
    shows.show1.push(
      episode('old', '2020-01-01'),
      episode('month', '2026-12', 'month'),
    );

    await expect(trigger.poll!(ctx)).resolves.toEqual([]);
    expect(spotify.calls).not.toContain('/v1/shows/show1');
  });

  it('baselines again when the show changes instead of replaying the new one', async () => {
    const store = new MemoryStore();
    await trigger.poll!(makeCtx(store, 'show1'));

    await expect(trigger.poll!(makeCtx(store, 'show2'))).resolves.toEqual([]);
    expect(store.data.get(EPISODES_KEY)).toEqual({
      showId: 'show2',
      ids: ['x1'],
    });
  });

  it('keeps a bounded list of seen episode ids', async () => {
    const store = new MemoryStore();
    store.data.set(EPISODES_KEY, {
      showId: 'show1',
      ids: Array.from({ length: MAX_SEEN_EPISODES }, (_, i) => `s${i}`),
    });
    await trigger.poll!(makeCtx(store));
    const { ids } = store.data.get(EPISODES_KEY) as { ids: string[] };
    expect(ids).toHaveLength(MAX_SEEN_EPISODES);
    expect(ids.slice(0, 2)).toEqual(['e2', 'e1']);
  });

  it('accepts a show URI or link and rejects a missing show', async () => {
    const store = new MemoryStore();
    await trigger.poll!(
      makeCtx(store, 'https://open.spotify.com/show/show2?si=abc'),
    );
    await trigger.poll!(makeCtx(store, 'spotify:show:show1'));
    expect(spotify.calls).toEqual([
      '/v1/shows/show2/episodes?limit=20',
      '/v1/shows/show1/episodes?limit=20',
    ]);

    const err = await trigger.poll!(makeCtx(store, '')).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ActionError);
    expect((err as ActionError).kind).toBe('fatal');
  });

  it('leaves the cursor untouched when Spotify fails', async () => {
    const store = new MemoryStore();
    store.data.set(EPISODES_KEY, { showId: 'show1', ids: ['e1'] });
    global.fetch = jest.fn(async () => json({}, 503)) as typeof fetch;

    const err = await trigger.poll!(makeCtx(store)).catch((e: unknown) => e);
    expect((err as ActionError).kind).toBe('retryable');
    expect(store.data.get(EPISODES_KEY)).toEqual({
      showId: 'show1',
      ids: ['e1'],
    });
  });

  it('test returns the latest episode without touching the store', async () => {
    const store = new MemoryStore();
    const events = await trigger.test!(makeCtx(store));
    expect(events.map((e) => [e.id, e.data.show_name])).toEqual([
      ['e2', 'Show show1'],
    ]);
    expect(store.data.size).toBe(0);
  });
});
