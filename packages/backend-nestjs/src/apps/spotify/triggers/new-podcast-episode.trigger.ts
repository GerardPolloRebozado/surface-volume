import type {
  PollingTrigger,
  RunContext,
  TriggerEvent,
} from '../../../workflow';
import { showChoices } from '../spotify.choices';
import {
  getAccessToken,
  getShowName,
  listLatestEpisodes,
  type SpotifyEpisode,
} from '../spotify.client';
import { spotifyId, textInput } from '../spotify.inputs';
import {
  isRecentRelease,
  releaseTimestamp,
  rememberIds,
} from '../spotify.recency';

export const EPISODES_KEY = 'episodes';
export const MAX_SEEN_EPISODES = 100;

interface SeenEpisodes {
  showId: string;
  ids: string[];
}

export function selectedShow(ctx: RunContext): string {
  return spotifyId(textInput(ctx.inputs?.show_id, 'show_id').trim(), 'show');
}

function toEvent(episode: SpotifyEpisode, showName: string): TriggerEvent {
  return {
    id: episode.id,
    occurredAt: releaseTimestamp(episode),
    data: {
      episode_id: episode.id,
      episode_name: episode.name ?? '',
      show_name: showName,
      description: episode.description ?? '',
      release_date: episode.release_date ?? '',
      duration_ms: episode.duration_ms ?? 0,
      spotify_url:
        episode.external_urls?.spotify ??
        `https://open.spotify.com/episode/${episode.id}`,
    },
  };
}

function byReleaseDate(a: SpotifyEpisode, b: SpotifyEpisode): number {
  return (a.release_date ?? '').localeCompare(b.release_date ?? '');
}

export const newPodcastEpisode: PollingTrigger = {
  key: 'new_podcast_episode',
  name: 'New podcast episode',
  description: 'Fires when a show you saved publishes a new episode.',
  type: 'polling',
  defaultIntervalSec: 3 * 60 * 60,
  inputFields: [
    {
      key: 'show_id',
      label: 'Show',
      type: 'select',
      required: true,
      helpText: 'A show saved in your Spotify library.',
      dynamicChoices: showChoices,
    },
  ],
  outputFields: [
    { key: 'episode_id', label: 'Episode ID', type: 'string' },
    { key: 'episode_name', label: 'Episode name', type: 'string' },
    { key: 'show_name', label: 'Show name', type: 'string' },
    { key: 'description', label: 'Description', type: 'text' },
    { key: 'release_date', label: 'Release date', type: 'string' },
    { key: 'duration_ms', label: 'Duration (ms)', type: 'number' },
    { key: 'spotify_url', label: 'Spotify link', type: 'string' },
  ],
  sample: {
    episode_id: '512ojhOuo1ktJprKbVcKyQ',
    episode_name: 'Episode 214: The history of the synthesizer',
    show_name: 'Example Show',
    description: 'How a lab instrument became the sound of pop music.',
    release_date: '2026-12-05',
    duration_ms: 2_745_000,
    spotify_url: 'https://open.spotify.com/episode/512ojhOuo1ktJprKbVcKyQ',
  },

  async poll(ctx: RunContext): Promise<TriggerEvent[]> {
    const token = getAccessToken(ctx);
    const showId = selectedShow(ctx);
    const episodes = await listLatestEpisodes(token, showId);
    const stored = await ctx.store.get<SeenEpisodes>(EPISODES_KEY);
    const ids = episodes.map((episode) => episode.id);
    const baseline = stored?.showId === showId ? stored.ids : undefined;

    const now = new Date();
    const known = new Set(baseline);
    const fresh = baseline
      ? episodes
          .filter((episode) => !known.has(episode.id))
          .filter((episode) => isRecentRelease(episode, now))
          .sort(byReleaseDate)
      : [];

    const showName = fresh.length > 0 ? await getShowName(token, showId) : '';
    await ctx.store.set(EPISODES_KEY, {
      showId,
      ids: rememberIds(baseline, ids, MAX_SEEN_EPISODES),
    });
    return fresh.map((episode) => toEvent(episode, showName));
  },

  async test(ctx: RunContext): Promise<TriggerEvent[]> {
    const token = getAccessToken(ctx);
    const showId = selectedShow(ctx);
    const latest = (await listLatestEpisodes(token, showId))
      .sort(byReleaseDate)
      .at(-1);
    if (!latest) return [];
    return [toEvent(latest, await getShowName(token, showId))];
  },
};
