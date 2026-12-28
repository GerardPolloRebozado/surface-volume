import { newMemberTrigger } from './triggers/new-member.trigger';
import { newMessageTrigger } from './triggers/new-message.trigger';
import { newThreadTrigger } from './triggers/new-thread.trigger';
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
      inputs: { channelId: 'chan-1', guildId: 'guild-1' },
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

  it('does not write a cursor when the first poll has no messages', async () => {
    const { ctx, memory } = context();
    const events = await newMessageTrigger.map!({ messages: [] }, ctx as never);
    expect(events).toEqual([]);
    expect(memory.values[MESSAGE_CURSOR]).toBeUndefined();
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

  it('polls and dedupes new members', async () => {
    const { ctx, memory } = context();
    const plan = await newMemberTrigger.plan!(ctx as never);
    expect(plan.calls[0].url).toContain('/guilds/guild-1/members');

    const seed = await newMemberTrigger.map!(
      { members: [{ user: { id: '101', username: 'first' } }] },
      ctx as never,
    );
    expect(seed).toEqual([]);

    const events = await newMemberTrigger.map!(
      {
        members: [
          { user: { id: '101', username: 'first' } },
          {
            user: { id: '102', username: 'second' },
            joined_at: '2026-11-30T11:00:00Z',
          },
        ],
      },
      ctx as never,
    );
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe('102');
    expect(events[0].data.username).toBe('second');
    expect(memory.values['members:seen']).toBe('102');
  });

  it('polls and filters new threads', async () => {
    const { ctx, memory } = context();
    const plan = await newThreadTrigger.plan!(ctx as never);
    expect(plan.calls[0].url).toBe(
      'https://discord.com/api/v10/guilds/guild-1/threads/active',
    );

    await newThreadTrigger.map!(
      { threads: [{ id: '101', name: 'old', parent_id: 'chan-1' }] },
      ctx as never,
    );
    const events = await newThreadTrigger.map!(
      {
        threads: [
          { id: '101', name: 'old', parent_id: 'chan-1' },
          {
            id: '102',
            name: 'new',
            parent_id: 'chan-1',
            created_at: '2026-11-30T11:00:00Z',
          },
          { id: '103', name: 'other', parent_id: 'chan-2' },
        ],
      },
      ctx as never,
    );

    expect(events).toHaveLength(1);
    expect(events[0].data).toEqual({
      threadId: '102',
      name: 'new',
      channelId: 'chan-1',
      createdAt: '2026-11-30T11:00:00Z',
    });
    expect(memory.values['threads:seen']).toBe('102');
  });
});
