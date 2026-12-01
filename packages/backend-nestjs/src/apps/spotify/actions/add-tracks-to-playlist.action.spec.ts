import type { RunContext } from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { addTracksToPlaylistAction } from './add-tracks-to-playlist.action';

function planOf(ctx: RunContext): ActionPlan {
  return addTracksToPlaylistAction.plan!(ctx) as ActionPlan;
}

const context = {
  inputs: {
    playlist_id: '3cEYpjA9oz9GiPac4AsH4n',
    track_uris: 'spotify:track:aaa spotify:track:bbb',
  },
  credential: {
    id: 'conn',
    userId: 'user',
    appId: 'spotify',
    displayName: 'Ada',
    status: 'active',
    credentials: { accessToken: 'secret-token' },
  },
  store: {
    get: async () => undefined,
    set: async () => undefined,
    delete: async () => undefined,
  },
} as RunContext;

describe('spotify add_tracks_to_playlist action', () => {
  it('plans one POST whose body is the track URIs', () => {
    const plan = planOf(context);
    const call = plan.calls[0];

    expect(plan.calls).toHaveLength(1);
    expect(call.method).toBe('POST');
    expect(call.url).toBe(
      'https://api.spotify.com/v1/playlists/3cEYpjA9oz9GiPac4AsH4n/items',
    );
    expect(call.headers?.Authorization).toBe('Bearer secret-token');
    expect(call.body).toEqual({
      uris: ['spotify:track:aaa', 'spotify:track:bbb'],
    });
    expect(call.outputs).toEqual({ snapshot_id: '$.snapshot_id' });
    expect(JSON.stringify(call.body)).not.toContain('secret-token');
  });

  it('splits more than 100 tracks into batches', () => {
    const uris = Array.from(
      { length: 101 },
      (_, index) => `spotify:track:t${index}`,
    );
    const plan = planOf({
      ...context,
      inputs: { playlist_id: 'playlist', track_uris: uris },
    });

    expect(plan.calls).toHaveLength(2);
    expect((plan.calls[0].body as { uris: string[] }).uris).toHaveLength(100);
    expect((plan.calls[1].body as { uris: string[] }).uris).toEqual([
      'spotify:track:t100',
    ]);
    expect(plan.calls[1].url).toBe(
      'https://api.spotify.com/v1/playlists/playlist/items',
    );
  });

  it('accepts a playlist URL', () => {
    const plan = planOf({
      ...context,
      inputs: {
        playlist_id:
          'https://open.spotify.com/playlist/3cEYpjA9oz9GiPac4AsH4n?si=1',
        track_uris: ['https://open.spotify.com/track/aaa'],
      },
    });

    expect(plan.calls[0].url).toContain(
      '/playlists/3cEYpjA9oz9GiPac4AsH4n/items',
    );
    expect(plan.calls[0].body).toEqual({ uris: ['spotify:track:aaa'] });
  });

  it('refuses to plan when the connection has no token', () => {
    expect(() => planOf({ ...context, credential: undefined })).toThrow(
      expect.objectContaining({ kind: 'auth_expired' }),
    );
  });

  it('refuses an empty track list', () => {
    expect(() =>
      planOf({
        ...context,
        inputs: { playlist_id: 'playlist', track_uris: '  ' },
      }),
    ).toThrow(expect.objectContaining({ kind: 'fatal' }));
  });
});
