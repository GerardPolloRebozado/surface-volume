import { ActionError, type RunContext } from '../../../workflow';
import { MemoryStore, json } from '../../gmail/gmail.testing-spec';
import type { SpotifyAlbum } from '../spotify.client';
import {
  MAX_SEEN_PER_GROUP,
  RELEASES_KEY,
  newArtistRelease as trigger,
} from './new-artist-release.trigger';

const NOW = new Date('2026-12-07T12:00:00.000Z');

type Catalogue = Record<
  string,
  { album: SpotifyAlbum[]; single: SpotifyAlbum[] }
>;

function release(
  id: string,
  releaseDate: string,
  artistId = 'art1',
  precision = 'day',
): SpotifyAlbum {
  return {
    id,
    name: `Album ${id}`,
    album_type: 'album',
    release_date: releaseDate,
    release_date_precision: precision,
    images: [{ url: `https://i.scdn.co/image/${id}-640` }, { url: 'small' }],
    external_urls: { spotify: `https://open.spotify.com/album/${id}` },
    artists: [
      { id: 'guest', name: 'Guest' },
      { id: artistId, name: `Artist ${artistId}` },
    ],
  };
}

function fakeSpotify(catalogue: Catalogue) {
  const albumCalls: string[] = [];
  const trackCalls: string[] = [];
  const fetchMock = jest.fn(async (input: string | URL) => {
    const url = new URL(String(input));
    const artist = /\/v1\/artists\/([^/]+)\/albums$/.exec(url.pathname);
    if (artist) {
      const group = url.searchParams.get('include_groups') as
        'album' | 'single';
      albumCalls.push(`${artist[1]}:${group}:${url.searchParams.get('limit')}`);
      return json({ items: catalogue[artist[1]]?.[group] ?? [], next: null });
    }
    const album = /\/v1\/albums\/([^/]+)\/tracks$/.exec(url.pathname);
    if (album) {
      trackCalls.push(album[1]);
      return json({
        items: [
          { uri: `spotify:track:${album[1]}1` },
          { uri: `spotify:track:${album[1]}2` },
        ],
        next: null,
      });
    }
    throw new Error(`unexpected ${url}`);
  });
  return { fetchMock, albumCalls, trackCalls };
}

function makeCtx(
  store: MemoryStore,
  inputs: Record<string, unknown> = {
    artist_ids: ['art1'],
    release_type: 'both',
  },
): RunContext {
  return {
    inputs,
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

describe('new_artist_release', () => {
  const realFetch = global.fetch;
  let catalogue: Catalogue;
  let spotify: ReturnType<typeof fakeSpotify>;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
    catalogue = {
      art1: {
        album: [release('old1', '2019-05-01')],
        single: [release('olds', '2021-01-01')],
      },
      art2: { album: [release('art2old', '2018-01-01', 'art2')], single: [] },
    };
    spotify = fakeSpotify(catalogue);
    global.fetch = spotify.fetchMock as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it('declares a 6 h polling trigger with the spec inputs and outputs', () => {
    expect(trigger.type).toBe('polling');
    expect(trigger.defaultIntervalSec).toBe(21_600);
    expect(trigger.inputFields.map((f) => f.key)).toEqual([
      'artist_ids',
      'release_type',
    ]);
    expect(trigger.inputFields[0].list).toBe(true);
    expect(trigger.inputFields[0].dynamicChoices).toBeDefined();
    expect(trigger.outputFields.map((f) => f.key)).toEqual([
      'artist_id',
      'artist_name',
      'album_id',
      'album_name',
      'album_type',
      'release_date',
      'track_uris',
      'spotify_url',
      'cover_url',
    ]);
  });

  it('records the discography on the first poll and fires nothing', async () => {
    const store = new MemoryStore();
    catalogue.art1.album.unshift(release('recent', '2026-12-05'));

    await expect(trigger.poll!(makeCtx(store))).resolves.toEqual([]);
    expect(store.data.get(RELEASES_KEY)).toEqual({
      'art1:album': ['recent', 'old1'],
      'art1:single': ['olds'],
    });
    expect(spotify.albumCalls).toEqual(['art1:album:10', 'art1:single:10']);
    expect(spotify.trackCalls).toEqual([]);
  });

  it('fires once for a new release with its tracks', async () => {
    const store = new MemoryStore();
    const ctx = makeCtx(store);
    await trigger.poll!(ctx);

    catalogue.art1.album.unshift(release('new1', '2026-12-04'));
    const events = await trigger.poll!(ctx);
    expect(events).toEqual([
      {
        id: 'new1',
        occurredAt: '2026-12-04T00:00:00.000Z',
        data: {
          artist_id: 'art1',
          artist_name: 'Artist art1',
          album_id: 'new1',
          album_name: 'Album new1',
          album_type: 'album',
          release_date: '2026-12-04',
          track_uris: ['spotify:track:new11', 'spotify:track:new12'],
          spotify_url: 'https://open.spotify.com/album/new1',
          cover_url: 'https://i.scdn.co/image/new1-640',
        },
      },
    ]);
    expect(spotify.trackCalls).toEqual(['new1']);

    await expect(trigger.poll!(ctx)).resolves.toEqual([]);
  });

  it('only polls the chosen release type', async () => {
    const store = new MemoryStore();
    const ctx = makeCtx(store, {
      artist_ids: ['art1'],
      release_type: 'single',
    });
    await trigger.poll!(ctx);
    catalogue.art1.album.unshift(release('newalbum', '2026-12-04'));
    catalogue.art1.single.unshift(release('newsingle', '2026-12-05'));

    const events = await trigger.poll!(ctx);
    expect(events.map((e) => e.id)).toEqual(['newsingle']);
    expect(spotify.albumCalls.every((call) => call.includes(':single:'))).toBe(
      true,
    );
  });

  it('baselines a release type added later instead of replaying it', async () => {
    const store = new MemoryStore();
    await trigger.poll!(
      makeCtx(store, { artist_ids: ['art1'], release_type: 'album' }),
    );
    catalogue.art1.single.unshift(release('s2026', '2026-12-01'));

    const events = await trigger.poll!(
      makeCtx(store, { artist_ids: ['art1'], release_type: 'both' }),
    );
    expect(events).toEqual([]);
    expect(store.data.get(RELEASES_KEY)).toHaveProperty('art1:single', [
      's2026',
      'olds',
    ]);
  });

  it('baselines an artist added later and drops artists that were removed', async () => {
    const store = new MemoryStore();
    await trigger.poll!(makeCtx(store));
    catalogue.art2.album.unshift(release('art2new', '2026-12-06', 'art2'));

    const events = await trigger.poll!(
      makeCtx(store, { artist_ids: 'art2', release_type: 'album' }),
    );
    expect(events).toEqual([]);
    expect(Object.keys(store.data.get(RELEASES_KEY) as object)).toEqual([
      'art2:album',
    ]);
  });

  it('ignores an unseen release older than the recency window or without a day', async () => {
    const store = new MemoryStore();
    const ctx = makeCtx(store);
    await trigger.poll!(ctx);
    catalogue.art1.album.push(release('backfill', '2015-03-01'));
    catalogue.art1.album.push(release('yearonly', '2026', 'art1', 'year'));
    catalogue.art1.single.unshift(release('fresh', '2026-11-10'));

    const events = await trigger.poll!(ctx);
    expect(events.map((e) => e.id)).toEqual(['fresh']);
    expect(store.data.get(RELEASES_KEY)).toHaveProperty('art1:album', [
      'old1',
      'backfill',
      'yearonly',
    ]);
  });

  it('fires a collaboration between two followed artists once, oldest first', async () => {
    const store = new MemoryStore();
    const ctx = makeCtx(store, {
      artist_ids: ['art1', 'art2'],
      release_type: 'album',
    });
    await trigger.poll!(ctx);
    const collab = release('collab', '2026-12-06', 'art2');
    catalogue.art1.album.unshift(collab);
    catalogue.art2.album.unshift(collab);
    catalogue.art2.album.unshift(release('solo', '2026-12-02', 'art2'));

    const events = await trigger.poll!(ctx);
    expect(events.map((e) => [e.id, e.data.artist_id])).toEqual([
      ['solo', 'art2'],
      ['collab', 'art1'],
    ]);
  });

  it('keeps at most a bounded number of seen ids per artist and type', async () => {
    const store = new MemoryStore();
    store.data.set(RELEASES_KEY, {
      'art1:album': Array.from(
        { length: MAX_SEEN_PER_GROUP },
        (_, i) => `s${i}`,
      ),
      'art1:single': ['olds'],
    });
    await trigger.poll!(makeCtx(store));
    const seen = (store.data.get(RELEASES_KEY) as Record<string, string[]>)[
      'art1:album'
    ];
    expect(seen).toHaveLength(MAX_SEEN_PER_GROUP);
    expect(seen[0]).toBe('old1');
  });

  it('accepts artist URIs and links, and rejects an empty selection', async () => {
    const store = new MemoryStore();
    await trigger.poll!(
      makeCtx(store, {
        artist_ids:
          'spotify:artist:art1, https://open.spotify.com/artist/art2?si=x',
        release_type: 'album',
      }),
    );
    expect(spotify.albumCalls).toEqual(['art1:album:10', 'art2:album:10']);

    const err = await trigger.poll!(makeCtx(store, { artist_ids: [] })).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ActionError);
    expect((err as ActionError).kind).toBe('fatal');
  });

  it('leaves the cursor untouched when Spotify fails', async () => {
    const store = new MemoryStore();
    store.data.set(RELEASES_KEY, {
      'art1:album': ['old1'],
      'art1:single': ['olds'],
    });
    global.fetch = jest.fn(async () => json({}, 503)) as typeof fetch;

    const err = await trigger.poll!(makeCtx(store)).catch((e: unknown) => e);
    expect((err as ActionError).kind).toBe('retryable');
    expect(store.data.get(RELEASES_KEY)).toEqual({
      'art1:album': ['old1'],
      'art1:single': ['olds'],
    });
  });

  it('test returns the latest release of the first artist without touching the store', async () => {
    const store = new MemoryStore();
    const events = await trigger.test!(makeCtx(store));
    expect(events.map((e) => e.id)).toEqual(['olds']);
    expect(store.data.size).toBe(0);
  });
});
