import { createHmac } from 'node:crypto';
import { ActionError, type IncomingWebhook } from '../../workflow';
import {
  assertEventSubCallback,
  createEventSubSubscription,
  deleteEventSubSubscription,
  eventSubChallenge,
  twitchAppToken,
  verifyEventSubSignature,
} from './twitch.eventsub';

const SECRET = 'a'.repeat(64);
const NOW = Date.parse('2026-12-07T18:00:00Z');

function signedRequest(
  body: unknown,
  type: string,
  options: { secret?: string; timestamp?: string; id?: string } = {},
): IncomingWebhook {
  const rawBody = Buffer.from(JSON.stringify(body));
  const id = options.id ?? 'message-1';
  const timestamp = options.timestamp ?? '2026-12-07T18:00:00.123456789Z';
  const signature = `sha256=${createHmac('sha256', options.secret ?? SECRET)
    .update(id + timestamp)
    .update(rawBody)
    .digest('hex')}`;
  return {
    workflowId: 'wf',
    method: 'POST',
    headers: {
      'twitch-eventsub-message-id': id,
      'twitch-eventsub-message-timestamp': timestamp,
      'twitch-eventsub-message-signature': signature,
      'twitch-eventsub-message-type': type,
    },
    query: {},
    rawBody,
    body,
    receivedAt: new Date(NOW).toISOString(),
  };
}

function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    json: async () => body,
  } as unknown as Response;
}

describe('eventsub signature', () => {
  const request = signedRequest({ event: {} }, 'notification');

  it('accepts a message signed with the trigger secret', () => {
    expect(verifyEventSubSignature(request, SECRET, NOW)).toBe(true);
  });

  it('rejects a message signed with another secret', () => {
    expect(verifyEventSubSignature(request, 'b'.repeat(64), NOW)).toBe(false);
  });

  it('rejects a body changed after signing', () => {
    const tampered = { ...request, rawBody: Buffer.from('{"event":{"x":1}}') };
    expect(verifyEventSubSignature(tampered, SECRET, NOW)).toBe(false);
  });

  it('rejects a message older than ten minutes', () => {
    expect(
      verifyEventSubSignature(request, SECRET, NOW + 10 * 60 * 1000 + 1000),
    ).toBe(false);
  });

  it('rejects a message without headers or without a secret', () => {
    expect(verifyEventSubSignature(request, undefined, NOW)).toBe(false);
    expect(
      verifyEventSubSignature({ ...request, headers: {} }, SECRET, NOW),
    ).toBe(false);
  });
});

describe('eventsub challenge', () => {
  it('answers the verification request with the raw challenge', () => {
    const request = signedRequest(
      { challenge: 'pogchamp-kappa-360noscope' },
      'webhook_callback_verification',
    );
    expect(eventSubChallenge(request)).toEqual({
      status: 200,
      body: 'pogchamp-kappa-360noscope',
      contentType: 'text/plain',
    });
  });

  it('ignores notifications', () => {
    expect(
      eventSubChallenge(signedRequest({ event: {} }, 'notification')),
    ).toBeNull();
  });
});

describe('eventsub callback url', () => {
  it('accepts a public HTTPS url', () => {
    expect(assertEventSubCallback('https://api.example.com/hooks/abc')).toBe(
      'https://api.example.com/hooks/abc',
    );
  });

  it.each([
    'http://localhost:8080/hooks/abc',
    'https://api.example.com:8443/hooks/abc',
  ])('rejects %s', (url) => {
    const error = (() => {
      try {
        assertEventSubCallback(url);
      } catch (caught) {
        return caught as ActionError;
      }
      throw new Error('expected a rejection');
    })();
    expect(error.kind).toBe('fatal');
    expect(error.message).toContain('HTTPS');
  });
});

describe('eventsub app calls', () => {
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

  it('gets an app token with the client credentials grant', async () => {
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      expect(String(input)).toBe('https://id.twitch.tv/oauth2/token');
      const body = new URLSearchParams(String(init?.body));
      expect(body.get('grant_type')).toBe('client_credentials');
      expect(body.get('client_secret')).toBe('twitch-secret');
      return json({ access_token: 'app-token', expires_in: 5_000_000 });
    }) as typeof fetch;

    await expect(twitchAppToken()).resolves.toBe('app-token');
  });

  it('never reports a rejected app client as an expired user credential', async () => {
    global.fetch = jest.fn(async () => json({}, 401)) as typeof fetch;

    const error = (await twitchAppToken().catch(
      (e: unknown) => e,
    )) as ActionError;
    expect(error).toBeInstanceOf(ActionError);
    expect(error.kind).toBe('fatal');
  });

  it('creates a webhook subscription with the callback and secret', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      if (String(input).endsWith('/oauth2/token')) {
        return json({ access_token: 'app-token' });
      }
      return json({ data: [{ id: 'sub-1' }] }, 202);
    }) as typeof fetch;

    const id = await createEventSubSubscription(
      {
        type: 'stream.online',
        version: '1',
        condition: { broadcaster_user_id: '1337' },
      },
      'https://api.example.com/hooks/abc',
      SECRET,
    );

    expect(id).toBe('sub-1');
    const create = calls[1];
    expect(create.url).toBe(
      'https://api.twitch.tv/helix/eventsub/subscriptions',
    );
    expect(create.init?.headers).toMatchObject({
      Authorization: 'Bearer app-token',
      'Client-Id': 'twitch-client',
    });
    expect(JSON.parse(String(create.init?.body))).toEqual({
      type: 'stream.online',
      version: '1',
      condition: { broadcaster_user_id: '1337' },
      transport: {
        method: 'webhook',
        callback: 'https://api.example.com/hooks/abc',
        secret: SECRET,
      },
    });
  });

  it('keeps the generic error for a 403 without a trigger message', async () => {
    global.fetch = jest.fn(async (input: string | URL) =>
      String(input).endsWith('/oauth2/token')
        ? json({ access_token: 'app-token' })
        : json({}, 403),
    ) as typeof fetch;

    const error = (await createEventSubSubscription(
      { type: 'stream.online', version: '1', condition: {} },
      'https://api.example.com/hooks/abc',
      SECRET,
    ).catch((e: unknown) => e)) as ActionError;

    expect(error.kind).toBe('fatal');
    expect(error.message).toBe('Twitch /eventsub/subscriptions status 403');
  });

  it('never sends the forbidden message to Twitch', async () => {
    const bodies: unknown[] = [];
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      if (String(input).endsWith('/oauth2/token')) {
        return json({ access_token: 'app-token' });
      }
      bodies.push(JSON.parse(String(init?.body)));
      return json({ data: [{ id: 'sub-1' }] }, 202);
    }) as typeof fetch;

    await createEventSubSubscription(
      {
        type: 'channel.follow',
        version: '2',
        condition: {},
        forbiddenMessage: 'Reconnect',
      },
      'https://api.example.com/hooks/abc',
      SECRET,
    );

    expect(bodies[0]).not.toHaveProperty('forbiddenMessage');
  });

  it('treats an already deleted subscription as deleted', async () => {
    global.fetch = jest.fn(async (input: string | URL) =>
      String(input).endsWith('/oauth2/token')
        ? json({ access_token: 'app-token' })
        : json({}, 404),
    ) as typeof fetch;

    await expect(deleteEventSubSubscription('sub-1')).resolves.toBeUndefined();
  });
});
