import {
  ActionError,
  type ActionDefinition,
  type RunContext,
} from '../../../workflow';
import type { ActionPlan, PlanCall } from '../../../workflow/action-plan';
import { getAccessToken } from '../spotify.client';
import { listInput, spotifyId, textInput } from '../spotify.inputs';

const API = 'https://api.spotify.com/v1';
const BATCH = 100;

/**
 * Spotify `add_tracks_to_playlist`.
 *
 * `plan` is what the workflow worker runs: one POST per 100 track URIs.
 * The last `snapshot_id` is the one Spotify would return after the final batch.
 */
export const addTracksToPlaylistAction: ActionDefinition = {
  key: 'add_tracks_to_playlist',
  name: 'Add tracks to a playlist',
  description: 'Appends tracks to one playlist on the connected account.',
  inputFields: [
    {
      key: 'playlist_id',
      label: 'Playlist',
      type: 'string',
      required: true,
      helpText: 'Playlist id, spotify:playlist: URI, or open.spotify.com URL.',
    },
    {
      key: 'track_uris',
      label: 'Track URIs',
      type: 'string',
      required: true,
      list: true,
      helpText: 'spotify:track: URIs, usually mapped from a new release.',
    },
  ],
  outputFields: [
    { key: 'playlist_id', label: 'Playlist ID', type: 'string' },
    { key: 'snapshot_id', label: 'Snapshot ID', type: 'string' },
  ],
  sample: {
    playlist_id: '3cEYpjA9oz9GiPac4AsH4n',
    snapshot_id: 'AAAABjsn/AAA',
  },

  plan(ctx): ActionPlan {
    const token = getAccessToken(ctx);
    const request = readRequest(ctx);
    return {
      calls: request.batches.map((uris, index) =>
        call(request.playlistId, uris, index, token),
      ),
    };
  },

  async run() {
    throw new Error('The Spotify action is executed by the worker');
  },
};

function readRequest(ctx: RunContext): {
  playlistId: string;
  batches: string[][];
} {
  const playlistId = playlistValue(ctx.inputs?.playlist_id);
  const uris = trackUris(ctx.inputs?.track_uris);
  const batches: string[][] = [];
  for (let index = 0; index < uris.length; index += BATCH) {
    batches.push(uris.slice(index, index + BATCH));
  }
  return { playlistId, batches };
}

function call(
  playlistId: string,
  uris: string[],
  index: number,
  token: string,
): PlanCall {
  return {
    id: `add_${index + 1}`,
    method: 'POST',
    url: tracksUrl(playlistId),
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: { uris },
    outputs: { snapshot_id: '$.snapshot_id' },
  };
}

function tracksUrl(playlistId: string): string {
  return `${API}/playlists/${encodeURIComponent(playlistId)}/items`;
}

function playlistValue(value: unknown): string {
  return spotifyId(textInput(value, 'playlist_id').trim(), 'playlist');
}

function trackUris(value: unknown): string[] {
  const items = listInput(value, 'track_uris');
  if (items.length === 0) {
    throw new ActionError('Missing track_uris', 'fatal');
  }
  return items.map(trackUri);
}

function trackUri(value: string): string {
  const fromUri = /^spotify:track:([A-Za-z0-9]+)$/.exec(value);
  if (fromUri) return `spotify:track:${fromUri[1]}`;
  const fromUrl = /track\/([A-Za-z0-9]+)/.exec(value);
  if (fromUrl) return `spotify:track:${fromUrl[1]}`;
  if (/^[A-Za-z0-9]+$/.test(value)) return `spotify:track:${value}`;
  throw new ActionError(`Invalid track URI ${value}`, 'fatal');
}
