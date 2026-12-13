import {
  ActionError,
  type ActionDefinition,
  type RunContext,
} from '../../../workflow';
import type { ActionPlan, PlanCall } from '../../../workflow/action-plan';
import { getAccessToken } from '../spotify.client';
import { listInput, spotifyId } from '../spotify.inputs';

const URL = 'https://api.spotify.com/v1/me/tracks';
const BATCH = 50;

export const saveToLibraryAction: ActionDefinition = {
  key: 'save_to_library',
  name: 'Save to library',
  description: 'Saves tracks to Liked songs on the connected account.',
  inputFields: [
    {
      key: 'track_uris',
      label: 'Track URIs',
      type: 'string',
      required: true,
      list: true,
      helpText: 'spotify:track: URIs, ids, or open.spotify.com track URLs.',
    },
  ],
  outputFields: [{ key: 'saved', label: 'Saved', type: 'boolean' }],
  sample: { saved: true },

  plan(ctx): ActionPlan {
    const token = getAccessToken(ctx);
    const batches = trackBatches(ctx.inputs?.track_uris);
    return {
      calls: batches.map((ids, index) => call(ids, index, token)),
    };
  },

  async run() {
    throw new Error('The Spotify action is executed by the worker');
  },
};

function call(ids: string[], index: number, token: string): PlanCall {
  return {
    id: `save_${index + 1}`,
    method: 'PUT',
    url: URL,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: { ids },
    outputs: { saved: '$.saved' },
  };
}

function trackBatches(value: unknown): string[][] {
  const ids = listInput(value, 'track_uris').map((item) =>
    spotifyId(item, 'track'),
  );
  if (ids.length === 0) {
    throw new ActionError('Missing track_uris', 'fatal');
  }
  const batches: string[][] = [];
  for (let index = 0; index < ids.length; index += BATCH) {
    batches.push(ids.slice(index, index + BATCH));
  }
  return batches;
}
