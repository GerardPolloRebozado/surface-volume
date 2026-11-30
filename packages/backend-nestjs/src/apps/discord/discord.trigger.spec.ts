import { newMessageTrigger } from './triggers/new-message.trigger';
import { MESSAGE_CURSOR } from './discord.parse';

function store(initial: Record<string, unknown> = {}) {
  const values = { ...initial };
  return {
    values,
    get: async <T>(key: string) => values[key] as T | undefined,
    set: async (key: string, value: unknown) => {
      values[key] = value;
    },
    delete: async (key: string) => {
      delete values[key];
    },
  };
}

function context(initial: Record<string, unknown> = {}) {
  const memory = store(initial);
  return {
    ctx: {
      inputs: { channelId: 'chan-1' },
      store: memory,
      credential: { credentials: { botToken: 'bot-token' } },
    },
    memory,
  };
}

const message = (id: string, bot = false) => ({
  id,
  channel_id: 'chan-1',
  author: { id: 'user-1', username: 'friend', bot },
  content: `message ${id}`,
  created_at: '2026-11-30T10:00:00.000Z',
});

describe('discord new_message_in_channel trigger', () => {
  it('builds a bot-token poll with the stored cursor', async () => {
    const { ctx } = context({ [MESSAGE_CURSOR]: '100' });
    const plan = await newMessageTrigger.plan!(ctx as never);
    const url = new URL(plan.calls[0].url);

    expect(url.pathname).toBe('/api/v10/channels/chan-1/messages');
    expect(url.searchParams.get('after')).toBe('100');
    expect(plan.calls[0].headers).toEqual({
      Accept: 'application/json',
      Authorization: 'Bot bot-token',
    });
    expect(plan.calls[0].outputs).toEqual({ messages: '$' });
  });

  it('seeds the cursor without emitting the backlog on the first poll', async () => {
    const { ctx, memory } = context();
    const events = await newMessageTrigger.map!(
      { messages: [message('101')] },
      ctx as never,
    );

    expect(events).toEqual([]);
    expect(memory.values[MESSAGE_CURSOR]).toBe('101');
  });

  it('emits newer human messages and skips bot messages', async () => {
    const { ctx, memory } = context({ [MESSAGE_CURSOR]: '101' });
    const events = await newMessageTrigger.map!(
      {
        messages: [
          message('99'),
          message('102'),
          message('103', true),
          { nope: true },
        ],
      },
      ctx as never,
    );

    expect(events).toHaveLength(1);
    expect(events[0].id).toBe('102');
    expect(events[0].data).toEqual({
      messageId: '102',
      channelId: 'chan-1',
      authorId: 'user-1',
      authorName: 'friend',
      content: 'message 102',
      createdAt: '2026-11-30T10:00:00.000Z',
    });
    expect(memory.values[MESSAGE_CURSOR]).toBe('103');
  });
});
