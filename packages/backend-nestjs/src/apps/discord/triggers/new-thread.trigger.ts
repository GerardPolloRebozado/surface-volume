import type {
  PollingPlan,
  PollingTrigger,
  RunContext,
  TriggerEvent,
} from '../../../workflow';
import { botHeaders, DISCORD_API, discordInputId } from '../discord.client';
import { seedOrAdvanceSnowflake } from '../../shared/poll-cursor';
import { threadOutputFields, threadSample } from '../discord.outputs';

const CURSOR = 'threads:seen';

interface Thread {
  id?: string;
  name?: string;
  parent_id?: string;
  created_at?: string;
}

function idOf(thread: Thread): string | undefined {
  return thread.id;
}

function asThreads(outputs: Record<string, unknown>): Thread[] {
  const value = outputs?.threads;
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Thread =>
      Boolean(item) &&
      typeof item === 'object' &&
      Boolean(idOf(item as Thread)),
  );
}

function guildId(ctx: RunContext): string {
  return discordInputId(ctx, 'guildId');
}

export const newThreadTrigger: PollingTrigger = {
  key: 'new_thread',
  name: 'New thread',
  description: 'Fires when a thread is created in a chosen Discord server.',
  type: 'polling',
  defaultIntervalSec: 60,
  inputFields: [
    { key: 'guildId', label: 'Server id', type: 'string', required: true },
    { key: 'channelId', label: 'Parent channel id', type: 'string' },
  ],
  outputFields: threadOutputFields,
  sample: threadSample,

  async plan(ctx: RunContext): Promise<PollingPlan> {
    return {
      calls: [
        {
          id: 'threads',
          method: 'GET',
          url: `${DISCORD_API}/guilds/${guildId(ctx)}/threads/active`,
          headers: botHeaders(ctx),
          outputs: { threads: '$' },
        },
      ],
    };
  },

  async map(
    outputs: Record<string, unknown>,
    ctx: RunContext,
  ): Promise<TriggerEvent[]> {
    const channel = String(ctx.inputs?.channelId ?? '').trim();
    const threads = channel
      ? asThreads(outputs).filter((thread) => thread.parent_id === channel)
      : asThreads(outputs);
    const newer = await seedOrAdvanceSnowflake(
      ctx.store,
      CURSOR,
      threads,
      idOf,
    );
    if (newer === undefined) return [];
    return newer.map((thread) => ({
      id: idOf(thread)!,
      occurredAt: thread.created_at,
      data: {
        threadId: idOf(thread)!,
        name: String(thread.name ?? ''),
        channelId: String(thread.parent_id ?? ''),
        createdAt: String(thread.created_at ?? ''),
      },
    }));
  },
};
