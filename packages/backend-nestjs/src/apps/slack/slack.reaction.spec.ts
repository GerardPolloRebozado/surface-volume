import type { IncomingWebhook, RunContext } from '../../workflow';
import { json, MemoryStore } from '../gmail/gmail.testing-spec';
import { findTrigger } from '../index';
import { channelChoices } from './slack.choices';
import { getMessage } from './slack.client';
import {
  asReactionEvent,
  matchesReactionInputs,
  routeAccepts,
  slackEventRoute,
} from './slack.parse';
import { reactionAdded } from './triggers/reaction-added.trigger';

const realFetch = global.fetch;

afterEach(() => {
  global.fetch = realFetch;
});

function body(event: Record<string, unknown> = {}) {
  return {
    type: 'event_callback',
    team_id: 'T1',
    event: {
      type: 'reaction_added',
      user: 'U2',
      reaction: 'ticket',
      item_user: 'U1',
      item: { type: 'message', channel: 'C123', ts: '1700000000.000100' },
      event_ts: '1700000050.000200',
      ...event,
    },
  };
}

function request(event: Record<string, unknown> = {}): IncomingWebhook {
  const payload = body(event);
  return {
    workflowId: 'wf-1',
    method: 'POST',
    headers: {},
    query: {},
    rawBody: Buffer.from(JSON.stringify(payload)),
    body: payload,
    receivedAt: '2026-12-02T10:00:00.000Z',
  };
}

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

type Messages = { ts: string; text: string; user: string }[];

function fakeSlack(history: Messages, replies: Messages = []) {
  const methods: string[] = [];
  const fetchMock = jest.fn(async (input: string | URL) => {
    const url = new URL(String(input));
    const method = url.pathname.replace('/api/', '');
    methods.push(method);
    if (method === 'conversations.history') {
      return json({ ok: true, messages: history });
    }
    if (method === 'conversations.replies') {
      return json({ ok: true, messages: replies });
    }
    if (method === 'chat.getPermalink') {
      return json({
        ok: true,
        permalink: 'https://acme.slack.com/archives/C123/p1',
      });
    }
    return json({ ok: false, error: 'unknown_method' });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return { fetchMock, methods };
}

describe('reaction parsing', () => {
  it('reads a reaction on a message', () => {
    expect(asReactionEvent(body())).toEqual({
      channel: 'C123',
      messageTs: '1700000000.000100',
      emoji: 'ticket',
      user: 'U2',
      itemUser: 'U1',
    });
  });

  it('ignores reactions on files and malformed bodies', () => {
    expect(
      asReactionEvent(body({ item: { type: 'file', file: 'F1' } })),
    ).toBeNull();
    expect(asReactionEvent(body({ reaction: '' }))).toBeNull();
    for (const value of [
      null,
      'x',
      [],
      {},
      { type: 'event_callback', event: { type: 'reaction_added' } },
    ]) {
      expect(asReactionEvent(value)).toBeNull();
    }
  });

  it('matches the emoji without colons, case and skin tone', () => {
    const reaction = asReactionEvent(
      body({ reaction: 'thumbsup::skin-tone-2' }),
    )!;
    expect(matchesReactionInputs(reaction, { emoji: ':thumbsup:' })).toBe(true);
    expect(matchesReactionInputs(reaction, { emoji: 'THUMBSUP' })).toBe(true);
    expect(
      matchesReactionInputs(reaction, { emoji: 'thumbsup::skin-tone-2' }),
    ).toBe(true);
    expect(matchesReactionInputs(reaction, { emoji: 'thumbs' })).toBe(false);
    expect(matchesReactionInputs(reaction, { emoji: '' })).toBe(false);
  });

  it('treats an empty channel as any channel', () => {
    const reaction = asReactionEvent(body())!;
    expect(matchesReactionInputs(reaction, { emoji: 'ticket' })).toBe(true);
    expect(
      matchesReactionInputs(reaction, { emoji: 'ticket', channel_id: '' }),
    ).toBe(true);
    expect(
      matchesReactionInputs(reaction, { emoji: 'ticket', channel_id: 'C123' }),
    ).toBe(true);
    expect(
      matchesReactionInputs(reaction, { emoji: 'ticket', channel_id: 'C999' }),
    ).toBe(false);
  });
});

describe('slackEventRoute', () => {
  it('routes messages and reactions to their trigger keys', () => {
    expect(
      slackEventRoute({
        type: 'event_callback',
        team_id: 'T1',
        event: {
          type: 'message',
          channel_type: 'channel',
          channel: 'C1',
          ts: '1.1',
        },
      }),
    ).toEqual({ triggerKey: 'new_channel_message', channel: 'C1' });
    expect(slackEventRoute(body())).toEqual({
      triggerKey: 'reaction_added',
      channel: 'C123',
    });
    expect(
      slackEventRoute({
        type: 'event_callback',
        event: { type: 'app_mention' },
      }),
    ).toBeNull();
  });

  it('accepts triggers on the same channel or without a channel', () => {
    const route = { triggerKey: 'reaction_added', channel: 'C123' };
    expect(routeAccepts(route, { channel_id: 'C123' })).toBe(true);
    expect(routeAccepts(route, {})).toBe(true);
    expect(routeAccepts(route, null)).toBe(true);
    expect(routeAccepts(route, { channel_id: 'C999' })).toBe(false);
  });
});

describe('getMessage', () => {
  it('uses the history result only when its ts is the reacted message', async () => {
    const { methods } = fakeSlack([
      { ts: '1700000000.000100', text: 'hi', user: 'U1' },
    ]);
    await expect(
      getMessage('xoxb-1', 'C123', '1700000000.000100'),
    ).resolves.toEqual({
      ts: '1700000000.000100',
      text: 'hi',
      user: 'U1',
    });
    expect(methods).toEqual(['conversations.history']);
  });

  it('falls back to conversations.replies for a thread reply', async () => {
    const { methods } = fakeSlack(
      [
        {
          ts: '1699999999.000001',
          text: 'older top-level message',
          user: 'U9',
        },
      ],
      [
        { ts: '1699999990.000001', text: 'parent', user: 'U3' },
        { ts: '1700000000.000100', text: 'the reply', user: 'U1' },
      ],
    );
    await expect(
      getMessage('xoxb-1', 'C123', '1700000000.000100'),
    ).resolves.toMatchObject({
      text: 'the reply',
    });
    expect(methods).toEqual(['conversations.history', 'conversations.replies']);
  });

  it('returns null when the message cannot be found', async () => {
    fakeSlack([], []);
    await expect(
      getMessage('xoxb-1', 'C123', '1700000000.000100'),
    ).resolves.toBeNull();
  });
});

describe('reaction_added trigger', () => {
  it('is registered as a webhook trigger with an optional channel choice', () => {
    expect(findTrigger('slack', 'reaction_added')).toBe(reactionAdded);
    const channel = reactionAdded.inputFields.find(
      (f) => f.key === 'channel_id',
    )!;
    expect(channel.required).toBe(false);
    expect(channel.dynamicChoices).toBe(channelChoices);
  });

  it('emits one enriched event with a stable id', async () => {
    fakeSlack([
      { ts: '1700000000.000100', text: 'Export is broken', user: 'U1' },
    ]);
    await expect(
      reactionAdded.parse(request(), ctx({ emoji: 'ticket' })),
    ).resolves.toEqual([
      {
        id: 'C123:1700000000.000100:ticket:U2',
        data: {
          emoji: 'ticket',
          reacting_user_id: 'U2',
          message_ts: '1700000000.000100',
          message_text: 'Export is broken',
          message_author_id: 'U1',
          channel_id: 'C123',
          permalink: 'https://acme.slack.com/archives/C123/p1',
        },
      },
    ]);
  });

  it('still emits with empty text when the message lookup fails', async () => {
    fakeSlack([], []);
    const [event] = await reactionAdded.parse(
      request({ item_user: undefined }),
      ctx({ emoji: 'ticket' }),
    );
    expect(event.data).toMatchObject({
      message_text: '',
      message_author_id: '',
    });
  });

  it('does not call Slack for another emoji or channel', async () => {
    const { fetchMock } = fakeSlack([]);
    await expect(
      reactionAdded.parse(request(), ctx({ emoji: 'eyes' })),
    ).resolves.toEqual([]);
    await expect(
      reactionAdded.parse(
        request(),
        ctx({ emoji: 'ticket', channel_id: 'C999' }),
      ),
    ).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
