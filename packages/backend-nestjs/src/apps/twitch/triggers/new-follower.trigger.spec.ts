import { createHmac } from 'node:crypto';
import {
  ActionError,
  type IncomingWebhook,
  type RunContext,
} from '../../../workflow';
import { newFollower } from './new-follower.trigger';

const SECRET = 'a'.repeat(64);
const ENDPOINT = { url: 'https://api.example.com/hooks/abc', secret: SECRET };

function context(externalAccountId?: string): RunContext {
  return {
    inputs: {},
    credential: externalAccountId
      ? {
          id: 'conn',
          userId: 'user',
          appId: 'twitch',
          displayName: 'ada',
          externalAccountId,
          status: 'active',
          credentials: { accessToken: 'user-token' },
        }
      : undefined,
    store: {
      get: async () => undefined,
      set: async () => undefined,
      delete: async () => undefined,
    },
  } as RunContext;
}

function request(body: unknown, type: string): IncomingWebhook {
  const rawBody = Buffer.from(JSON.stringify(body));
  const timestamp = new Date().toISOString();
  return {
    workflowId: 'wf',
    method: 'POST',
    headers: {
      'twitch-eventsub-message-id': 'message-1',
      'twitch-eventsub-message-timestamp': timestamp,
      'twitch-eventsub-message-signature': `sha256=${createHmac(
        'sha256',
        SECRET,
      )
        .update(`message-1${timestamp}`)
        .update(rawBody)
        .digest('hex')}`,
      'twitch-eventsub-message-type': type,
    },
    query: {},
    rawBody,
    body,
    receivedAt: timestamp,
  };
}

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
  } as unknown as Response;
}

const notification = {
  subscription: { type: 'channel.follow', version: '2' },
  event: {
    user_id: '1234',
    user_login: 'cool_user',
    user_name: 'Cool_User',
    broadcaster_user_id: '141981764',
    broadcaster_user_login: 'ada',
    broadcaster_user_name: 'Ada',
    followed_at: '2026-12-07T18:00:00.123456789Z',
  },
};

describe('twitch new_follower trigger', () => {
  const originalFetch = global.fetch;
  const env = { ...process.env };

  beforeEach(() => {
    process.env.TWITCH_CLIENT_ID = 'twitch-client';
    process.env.TWITCH_CLIENT_SECRET = 'twitch-secret';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...env };
  });

  it("subscribes to channel.follow v2 on the connected user's channel", async () => {
    const bodies: unknown[] = [];
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      if (String(input).endsWith('/oauth2/token')) {
        return json({ access_token: 'app-token' });
      }
      expect(init?.headers).toMatchObject({
        Authorization: 'Bearer app-token',
      });
      bodies.push(JSON.parse(String(init?.body)));
      return json({ data: [{ id: 'sub-1' }] }, 202);
    }) as typeof fetch;

    const result = await newFollower.subscribe!(context('141981764'), ENDPOINT);

    expect(result).toEqual({ subscriptionId: 'sub-1' });
    expect(bodies[0]).toMatchObject({
      type: 'channel.follow',
      version: '2',
      condition: {
        broadcaster_user_id: '141981764',
        moderator_user_id: '141981764',
      },
    });
  });

  it('asks the user to reconnect when Twitch refuses the subscription', async () => {
    global.fetch = jest.fn(async (input: string | URL) =>
      String(input).endsWith('/oauth2/token')
        ? json({ access_token: 'app-token' })
        : json(
            {
              status: 403,
              message: 'subscription missing proper authorization',
            },
            403,
          ),
    ) as typeof fetch;

    const error = (await newFollower.subscribe!(
      context('141981764'),
      ENDPOINT,
    ).catch((e: unknown) => e)) as ActionError;

    expect(error).toBeInstanceOf(ActionError);
    expect(error.kind).toBe('fatal');
    expect(error.message).toContain('Reconnect your Twitch account');
    expect(error.message).toContain('moderator:read:followers');
  });

  it('asks for a connection when the trigger has none', async () => {
    global.fetch = jest.fn() as typeof fetch;

    const error = (await newFollower.subscribe!(context(), ENDPOINT).catch(
      (e: unknown) => e,
    )) as ActionError;

    expect(error).toBeInstanceOf(ActionError);
    expect(error.kind).toBe('fatal');
    expect(error.message).toContain('Twitch connection');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('turns a follow notification into one event', async () => {
    const events = await newFollower.parse(
      request(notification, 'notification'),
      context('141981764'),
    );

    expect(events).toEqual([
      {
        id: '141981764:1234:2026-12-07T18:00:00.123456789Z',
        occurredAt: '2026-12-07T18:00:00.123456789Z',
        data: {
          follower_id: '1234',
          follower_name: 'Cool_User',
          followed_at: '2026-12-07T18:00:00.123456789Z',
        },
      },
    ]);
  });

  it('gives the same event id when Twitch redelivers the follow', async () => {
    const first = await newFollower.parse(
      request(notification, 'notification'),
      context('141981764'),
    );
    const again = await newFollower.parse(
      request(notification, 'notification'),
      context('141981764'),
    );
    expect(again[0].id).toBe(first[0].id);
  });

  it.each(['revocation', 'webhook_callback_verification'])(
    'emits nothing for a %s message',
    async (type) => {
      expect(
        await newFollower.parse(request(notification, type), context()),
      ).toEqual([]);
    },
  );

  it('verifies the signature with the trigger secret', async () => {
    const req = request(notification, 'notification');
    expect(await newFollower.verify!(req, { signingSecret: SECRET })).toBe(
      true,
    );
    expect(
      await newFollower.verify!(req, { signingSecret: 'b'.repeat(64) }),
    ).toBe(false);
  });
});
