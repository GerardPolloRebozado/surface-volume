import {
  ActionError,
  type PollingTrigger,
  type RunContext,
  type TriggerEvent,
} from '../../../workflow';
import { artistChoices } from '../spotify.choices';
import {
  getAccessToken,
  listAlbumTrackUris,
  listLatestReleases,
  type ReleaseGroup,
  type SpotifyAlbum,
} from '../spotify.client';
import { listInput, spotifyId } from '../spotify.inputs';

export const RELEASES_KEY = 'releases';
export const MAX_SEEN_PER_GROUP = 50;
export const RECENT_RELEASE_DAYS = 30;
const DAY_MS = 86_400_000;

type SeenReleases = Record<string, string[]>;

interface Release {
  artistId: string;
  album: SpotifyAlbum;
}

export function selectedArtists(ctx: RunContext): string[] {
  const ids = listInput(ctx.inputs?.artist_ids, 'artist_ids').map((value) =>
    spotifyId(value, 'artist'),
  );
  if (ids.length === 0) {
    throw new ActionError('Choose at least one artist', 'fatal');
  }
  return [...new Set(ids)];
}

export function selectedGroups(ctx: RunContext): ReleaseGroup[] {
  const type = String(ctx.inputs?.release_type ?? 'both');
  if (type === 'album' || type === 'single') return [type];
  return ['album', 'single'];
}

export function isRecentRelease(album: SpotifyAlbum, now: Date): boolean {
  if (album.release_date_precision !== 'day') return false;
  const released = Date.parse(`${album.release_date}T00:00:00.000Z`);
  if (!Number.isFinite(released)) return false;
  return now.getTime() - released <= RECENT_RELEASE_DAYS * DAY_MS;
}

function groupKey(artistId: string, group: ReleaseGroup): string {
  return `${artistId}:${group}`;
}

function remember(previous: string[] | undefined, current: string[]): string[] {
  return [...new Set([...current, ...(previous ?? [])])].slice(
    0,
    MAX_SEEN_PER_GROUP,
  );
}

async function toEvent(token: string, release: Release): Promise<TriggerEvent> {
  const { artistId, album } = release;
  const artist =
    album.artists?.find((candidate) => candidate.id === artistId) ??
    album.artists?.[0];
  const releaseDate = album.release_date ?? '';
  return {
    id: album.id,
    occurredAt:
      album.release_date_precision === 'day'
        ? `${releaseDate}T00:00:00.000Z`
        : undefined,
    data: {
      artist_id: artistId,
      artist_name: artist?.name ?? '',
      album_id: album.id,
      album_name: album.name ?? '',
      album_type: album.album_type ?? '',
      release_date: releaseDate,
      track_uris: await listAlbumTrackUris(token, album.id),
      spotify_url:
        album.external_urls?.spotify ??
        `https://open.spotify.com/album/${album.id}`,
      cover_url: album.images?.[0]?.url ?? '',
    },
  };
}

function byReleaseDate(a: Release, b: Release): number {
  return (a.album.release_date ?? '').localeCompare(b.album.release_date ?? '');
}

export const newArtistRelease: PollingTrigger = {
  key: 'new_artist_release',
  name: 'New release by artist',
  description:
    'Fires when one of the chosen artists releases a new album or single.',
  type: 'polling',
  defaultIntervalSec: 6 * 60 * 60,
  inputFields: [
    {
      key: 'artist_ids',
      label: 'Artists',
      type: 'select',
      required: true,
      list: true,
      helpText: 'Artists you follow on Spotify.',
      dynamicChoices: artistChoices,
    },
    {
      key: 'release_type',
      label: 'Release type',
      type: 'select',
      required: false,
      default: 'both',
      choices: [
        { value: 'both', label: 'Albums and singles' },
        { value: 'album', label: 'Albums' },
        { value: 'single', label: 'Singles' },
      ],
    },
  ],
  outputFields: [
    { key: 'artist_id', label: 'Artist ID', type: 'string' },
    { key: 'artist_name', label: 'Artist name', type: 'string' },
    { key: 'album_id', label: 'Album ID', type: 'string' },
    { key: 'album_name', label: 'Album name', type: 'string' },
    { key: 'album_type', label: 'Album type', type: 'string' },
    { key: 'release_date', label: 'Release date', type: 'string' },
    { key: 'track_uris', label: 'Track URIs', type: 'json' },
    { key: 'spotify_url', label: 'Spotify link', type: 'string' },
    { key: 'cover_url', label: 'Cover image', type: 'string' },
  ],
  sample: {
    artist_id: '4Z8W4fKeB5YxbusRsdQVPb',
    artist_name: 'Radiohead',
    album_id: '6dVIqQ8qmQ5GBnJ9shOYGE',
    album_name: 'OK Computer OKNOTOK 1997 2017',
    album_type: 'album',
    release_date: '2026-12-04',
    track_uris: [
      'spotify:track:2kRFrWaLWiKq48YYVdGcm8',
      'spotify:track:1ZNjDgjlvaWVoBn1pxOGwi',
    ],
    spotify_url: 'https://open.spotify.com/album/6dVIqQ8qmQ5GBnJ9shOYGE',
    cover_url:
      'https://i.scdn.co/image/ab67616d0000b273c8b444df094279e70d0ed856',
  },

  async poll(ctx: RunContext): Promise<TriggerEvent[]> {
    const token = getAccessToken(ctx);
    const artists = selectedArtists(ctx);
    const groups = selectedGroups(ctx);
    const stored = await ctx.store.get<SeenReleases>(RELEASES_KEY);
    const now = new Date();

    const next: SeenReleases = {};
    const fresh = new Map<string, Release>();
    for (const artistId of artists) {
      for (const group of groups) {
        const key = groupKey(artistId, group);
        const albums = await listLatestReleases(token, artistId, group);
        const seen = stored?.[key];
        next[key] = remember(
          seen,
          albums.map((album) => album.id),
        );
        if (!seen) continue;
        const known = new Set(seen);
        for (const album of albums) {
          if (known.has(album.id) || fresh.has(album.id)) continue;
          if (!isRecentRelease(album, now)) continue;
          fresh.set(album.id, { artistId, album });
        }
      }
    }

    const events: TriggerEvent[] = [];
    for (const release of [...fresh.values()].sort(byReleaseDate)) {
      events.push(await toEvent(token, release));
    }
    await ctx.store.set(RELEASES_KEY, next);
    return events;
  },

  async test(ctx: RunContext): Promise<TriggerEvent[]> {
    const token = getAccessToken(ctx);
    const [artistId] = selectedArtists(ctx);
    const releases: Release[] = [];
    for (const group of selectedGroups(ctx)) {
      for (const album of await listLatestReleases(token, artistId, group)) {
        releases.push({ artistId, album });
      }
    }
    const latest = releases.sort(byReleaseDate).at(-1);
    return latest ? [await toEvent(token, latest)] : [];
  },
};
