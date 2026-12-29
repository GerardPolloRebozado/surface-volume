import { ActionError } from '../../workflow';
import { mastodonPlan, stringValue } from './mastodon.plan';

describe('mastodon plan helpers', () => {
  const ctx = {
    runId: 'run-1',
    nodeId: 'node-1',
    credential: {
      credentials: {
        instanceUrl: 'https://mastodon.social',
        accessToken: 'secret-token',
      },
    },
  };

  it('stringifies values and treats null as empty', () => {
    expect(stringValue(undefined)).toBe('');
    expect(stringValue(null)).toBe('');
    expect(stringValue(0)).toBe('0');
    expect(stringValue('ok')).toBe('ok');
  });

  it('puts the token only in the Authorization header', () => {
    const plan = mastodonPlan(ctx as never, {
      id: 'favourite',
      method: 'POST',
      path: '/api/v1/statuses/123/favourite',
      outputs: { id: '$.id' },
    });
    expect(plan.calls[0].url).toBe(
      'https://mastodon.social/api/v1/statuses/123/favourite',
    );
    expect(plan.calls[0].headers).toEqual({
      Accept: 'application/json',
      Authorization: 'Bearer secret-token',
      'Idempotency-Key': 'run-1:node-1',
    });
    expect(JSON.stringify(plan.calls[0].body ?? {})).not.toContain(
      'secret-token',
    );
  });

  it('fails as auth_expired without an instance token', () => {
    expect(() =>
      mastodonPlan({ runId: 'run-1', nodeId: 'node-1' } as never, {
        id: 'favourite',
        method: 'POST',
        path: '/api/v1/statuses/123/favourite',
        outputs: { id: '$.id' },
      }),
    ).toThrow(
      expect.objectContaining({
        kind: 'auth_expired',
      }),
    );
    expect(() =>
      mastodonPlan({ runId: 'run-1', nodeId: 'node-1' } as never, {
        id: 'favourite',
        method: 'POST',
        path: '/api/v1/statuses/123/favourite',
        outputs: { id: '$.id' },
      }),
    ).toThrow(ActionError);
  });
});
