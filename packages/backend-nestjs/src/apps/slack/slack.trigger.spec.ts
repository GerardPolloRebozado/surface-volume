import type { IncomingWebhook, RunContext } from '../../workflow';
import { json, MemoryStore } from '../gmail/gmail.testing-spec';
import { findTrigger } from '../index';
import { channelChoices } from './slack.choices';
import { newChannelMessage } from './triggers/new-channel-message.trigger';

const realFetch = global.fetch;

function ctx(inputs: Record<string, unknown>): RunContext {
  return {
    inputs,
    store: new MemoryStore(),
    credential: {
      id: 'conn-1',
      userId: 'user-1',
      appId: 'slack',
      displayName: 'Acme',
      credentials: { accessToken: 'xoxb-1' },
      status: 'active',
    },
  };
}

function request(event: Record<string, unknown>): IncomingWebhook {
  const body = {
    type: 'event_callback',
    team_id: 'T1',
    event: {
      type: 'message',
      channel_type: 'channel',
      channel: 'C123',
      user: 'U1',
      text: 'urgent: build is red',
      ts: '1700000000.000100',
      ...event,
    },
  };
  return {
    workflowId: 'wf-1',
    method: 'POST',
    headers: {},
    query: {},
    rawBody: Buffer.from(JSON.stringify(body)),
    body,
    receivedAt: '2026-12-02T10:00:00.000Z',
  };
}

function fakeSlack() {
  const methods: string[] = [];
  const fetchMock = jest.fn(async (input: string | URL) => {
    const url = new URL(String(input));
    const method = url.pathname.replace('/api/', '');
    methods.push(method);
    if (method === 'users.info') {
      return json({
        ok: true,
        user: { name: 'ana', profile: { display_name: 'Ana' } },
      });
    }
    if (method === 'chat.getPermalink') {
      return json({
        ok: true,
        permalink: `https://acme.slack.com/archives/${url.searchParams.get('channel')}/p1`,
      });
    }
    if (method === 'conversations.list') {
      return json({ ok: true, channels: [{ id: 'C123', name: 'support' }] });
    }
    return json({ ok: false, error: 'unknown_method' });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return { fetchMock, methods };
}

afterEach(() => {
  global.fetch = realFetch;
});

describe('new_channel_message', () => {
  it('is registered in the catalogue as a webhook trigger', () => {
    expect(findTrigger('slack', 'new_channel_message')).toBe(newChannelMessage);
    expect(newChannelMessage.type).toBe('webhook');
  });

  it('lists public channels as dynamic choices', async () => {
    fakeSlack();
    const field = newChannelMessage.inputFields.find(
      (f) => f.key === 'channel_id',
    )!;
    expect(field.dynamicChoices).toBe(channelChoices);
    await expect(channelChoices(ctx({}))).resolves.toEqual([
      { value: 'C123', label: '#support' },
    ]);
  });

  it('emits one enriched event with a stable id', async () => {
    fakeSlack();
    const events = await newChannelMessage.parse(
      request({}),
      ctx({ channel_id: 'C123', contains: 'urgent' }),
    );
    expect(events).toEqual([
      {
        id: 'C123:1700000000.000100',
        occurredAt: '2023-11-14T22:13:20.000Z',
        data: {
          message_ts: '1700000000.000100',
          channel_id: 'C123',
          user_id: 'U1',
          user_name: 'Ana',
          text: 'urgent: build is red',
          permalink: 'https://acme.slack.com/archives/C123/p1',
          thread_ts: '',
        },
      },
    ]);
  });

  it('does not call Slack when the message is filtered out', async () => {
    const { fetchMock } = fakeSlack();
    await expect(
      newChannelMessage.parse(
        request({}),
        ctx({ channel_id: 'C123', contains: 'deploy' }),
      ),
    ).resolves.toEqual([]);
    await expect(
      newChannelMessage.parse(
        request({ bot_id: 'B1' }),
        ctx({ channel_id: 'C123' }),
      ),
    ).resolves.toEqual([]);
    await expect(
      newChannelMessage.parse(
        request({ subtype: 'message_changed' }),
        ctx({ channel_id: 'C123' }),
      ),
    ).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
