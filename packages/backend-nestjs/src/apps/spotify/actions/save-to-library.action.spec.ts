import type { RunContext } from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { findAction } from '../../index';
import { spotifyApp } from '../spotify.app';
import { saveToLibraryAction } from './save-to-library.action';

function planOf(ctx: RunContext): ActionPlan {
  return saveToLibraryAction.plan!(ctx) as ActionPlan;
}

const context = {
  inputs: {
    track_uris: 'spotify:track:aaa https://open.spotify.com/track/bbb',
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

describe('spotify save_to_library action', () => {
  it('is registered and asks connect for user-library-modify', () => {
    expect(findAction('spotify', 'save_to_library')?.key).toBe(
      'save_to_library',
    );
    expect(spotifyApp.auth.type).toBe('oauth2');
    if (spotifyApp.auth.type === 'oauth2') {
      expect(spotifyApp.auth.scopes).toContain('user-library-modify');
    }
  });

  it('plans one PUT of track ids', () => {
    const plan = planOf(context);
    const call = plan.calls[0];

    expect(plan.calls).toHaveLength(1);
    expect(call.method).toBe('PUT');
    expect(call.url).toBe('https://api.spotify.com/v1/me/tracks');
    expect(call.headers?.Authorization).toBe('Bearer secret-token');
    expect(call.body).toEqual({ ids: ['aaa', 'bbb'] });
    expect(call.outputs).toEqual({ saved: '$.saved' });
    expect(JSON.stringify(call.body)).not.toContain('secret-token');
  });

  it('splits more than 50 tracks into batches', () => {
    const uris = Array.from({ length: 51 }, (_, index) => `track${index}`);
    const plan = planOf({ ...context, inputs: { track_uris: uris } });

    expect(plan.calls).toHaveLength(2);
    expect((plan.calls[0].body as { ids: string[] }).ids).toHaveLength(50);
    expect((plan.calls[1].body as { ids: string[] }).ids).toEqual(['track50']);
  });

  it('refuses to plan when the connection has no token', () => {
    expect(() => planOf({ ...context, credential: undefined })).toThrow(
      expect.objectContaining({ kind: 'auth_expired' }),
    );
  });

  it('refuses an empty track list', () => {
    expect(() => planOf({ ...context, inputs: { track_uris: '  ' } })).toThrow(
      expect.objectContaining({ kind: 'fatal' }),
    );
  });
});
