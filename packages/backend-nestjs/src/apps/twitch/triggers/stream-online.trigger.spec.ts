import { createHmac } from 'node:crypto';
import {
  ActionError,
  type IncomingWebhook,
  type RunContext,
} from '../../../workflow';
import { streamOnline } from './stream-online.trigger';

const SECRET = 'a'.repeat(64);

function context(inputs: Record<string, unknown>): RunContext {
  return {
    inputs,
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
  subscription: { type: 'stream.online', version: '1' },
  event: {
    id: '9001',
    broadcaster_user_id: '1337',
    broadcaster_user_login: 'cool_user',
    broadcaster_user_name: 'Cool_User',
    type: 'live',
    started_at: '2026-12-07T18:00:00Z',
  },
};

describe('twitch stream_online trigger', () => {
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

  function helix(routes: Record<string, () => Response>): string[] {
    const urls: string[] = [];
    global.fetch = jest.fn(async (input: string | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.endsWith('/oauth2/token')) return json({ access_token: 'app' });
      const route = Object.keys(routes).find((path) => url.includes(path));
      if (!route) throw new Error(`unexpected ${url}`);
      return routes[route]();
    }) as typeof fetch;
    return urls;
  }

  it('resolves the channel name and subscribes to stream.online', async () => {
    const urls = helix({
      '/helix/users?login=cool_user': () => json({ data: [{ id: '1337' }] }),
      '/helix/eventsub/subscriptions': () =>
        json({ data: [{ id: 'sub-1' }] }, 202),
    });

    const result = await streamOnline.subscribe!(
      context({ broadcaster_login: 'https://www.twitch.tv/Cool_User' }),
      { url: 'https://api.example.com/hooks/abc', secret: SECRET },
    );

    expect(result).toEqual({ subscriptionId: 'sub-1' });
    expect(urls).toContain('https://api.twitch.tv/helix/users?login=cool_user');
  });

  it('fails clearly for an unknown channel', async () => {
    helix({ '/helix/users': () => json({ data: [] }) });

    const error = (await streamOnline.subscribe!(
      context({ broadcaster_login: 'nobody_here' }),
      {
        url: 'https://api.example.com/hooks/abc',
        secret: SECRET,
      },
    ).catch((e: unknown) => e)) as ActionError;
    expect(error).toBeInstanceOf(ActionError);
    expect(error.message).toBe('No Twitch channel named nobody_here');
  });

  it('rejects a channel name Twitch would not accept', async () => {
    const error = (await streamOnline.subscribe!(
      context({ broadcaster_login: 'not a name!' }),
      {
        url: 'https://api.example.com/hooks/abc',
        secret: SECRET,
      },
    ).catch((e: unknown) => e)) as ActionError;
    expect(error.kind).toBe('fatal');
  });

  it('verifies the signature with the trigger secret', async () => {
    const req = request(notification, 'notification');
    expect(await streamOnline.verify!(req, { signingSecret: SECRET })).toBe(
      true,
    );
    expect(
      await streamOnline.verify!(req, { signingSecret: 'b'.repeat(64) }),
    ).toBe(false);
  });

  it('turns a notification into one event with the channel title', async () => {
    helix({
      '/helix/channels?broadcaster_id=1337': () =>
        json({ data: [{ title: 'Ranked grind', game_name: 'VALORANT' }] }),
    });

    const events = await streamOnline.parse(
      request(notification, 'notification'),
      context({}),
    );

    expect(events).toEqual([
      {
        id: '9001',
        occurredAt: '2026-12-07T18:00:00Z',
        data: {
          broadcaster_id: '1337',
          broadcaster_name: 'Cool_User',
          title: 'Ranked grind',
          game_name: 'VALORANT',
          started_at: '2026-12-07T18:00:00Z',
          stream_url: 'https://www.twitch.tv/cool_user',
        },
      },
    ]);
  });

  it('still fires when the channel lookup fails', async () => {
    helix({ '/helix/channels': () => json({}, 503) });

    const [event] = await streamOnline.parse(
      request(notification, 'notification'),
      context({}),
    );
    expect(event.data.title).toBe('');
    expect(event.data.game_name).toBe('');
    expect(event.data.stream_url).toBe('https://www.twitch.tv/cool_user');
  });

  it.each(['revocation', 'webhook_callback_verification'])(
    'emits nothing for a %s message',
    async (type) => {
      global.fetch = jest.fn() as typeof fetch;
      expect(
        await streamOnline.parse(request(notification, type), context({})),
      ).toEqual([]);
      expect(global.fetch).not.toHaveBeenCalled();
    },
  );
});
