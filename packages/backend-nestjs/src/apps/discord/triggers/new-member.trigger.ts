import type {
  PollingPlan,
  PollingTrigger,
  RunContext,
  TriggerEvent,
} from '../../../workflow';
import { botHeaders, DISCORD_API, discordInputId } from '../discord.client';
import { seedOrAdvanceSnowflake } from '../../shared/poll-cursor';
import { memberOutputFields, memberSample } from '../discord.outputs';

const CURSOR = 'members:seen';

interface GuildMember {
  user?: { id?: string; username?: string };
  joined_at?: string;
}

function idOf(member: GuildMember): string | undefined {
  return member.user?.id;
}

function asMembers(outputs: Record<string, unknown>): GuildMember[] {
  const value = outputs?.members;
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is GuildMember =>
      Boolean(item) &&
      typeof item === 'object' &&
      Boolean(idOf(item as GuildMember)),
  );
}

function guildId(ctx: RunContext): string {
  return discordInputId(ctx, 'guildId');
}

export const newMemberTrigger: PollingTrigger = {
  key: 'new_member',
  name: 'New member',
  description: 'Fires when a user joins a chosen Discord server.',
  type: 'polling',
  defaultIntervalSec: 60,
  inputFields: [
    { key: 'guildId', label: 'Server id', type: 'string', required: true },
  ],
  outputFields: memberOutputFields,
  sample: memberSample,

  async plan(ctx: RunContext): Promise<PollingPlan> {
    const cursor = await ctx.store.get<string>(CURSOR);
    const url = new URL(`${DISCORD_API}/guilds/${guildId(ctx)}/members`);
    url.searchParams.set('limit', '50');
    if (cursor) url.searchParams.set('after', cursor);
    return {
      calls: [
        {
          id: 'members',
          method: 'GET',
          url: url.toString(),
          headers: botHeaders(ctx),
          outputs: { members: '$' },
        },
      ],
    };
  },

  async map(
    outputs: Record<string, unknown>,
    ctx: RunContext,
  ): Promise<TriggerEvent[]> {
    const members = asMembers(outputs);
    const newer = await seedOrAdvanceSnowflake(
      ctx.store,
      CURSOR,
      members,
      idOf,
    );
    if (newer === undefined) return [];
    return newer.map((member) => ({
      id: idOf(member)!,
      occurredAt: member.joined_at,
      data: {
        userId: idOf(member)!,
        username: String(member.user?.username ?? ''),
        joinedAt: String(member.joined_at ?? ''),
      },
    }));
  },
};
