import type {
  PollingPlan,
  PollingTrigger,
  RunContext,
  TriggerEvent,
} from '../../../workflow';
import { botAuthHeaders, DISCORD_API, discordInputId } from '../discord.client';
import {
  asMessages,
  humanMessages,
  MESSAGE_CURSOR,
  toMessageEvent,
} from '../discord.parse';
import { messageOutputFields, messageSample } from '../discord.outputs';
import { seedOrAdvanceSnowflake } from '../../shared/poll-cursor';

export const newMessageTrigger: PollingTrigger = {
  key: 'new_message_in_channel',
  name: 'New message in channel',
  description:
    'Fires when a user posts a new message in a chosen Discord channel.',
  type: 'polling',
  defaultIntervalSec: 60,
  inputFields: [
    {
      key: 'channelId',
      label: 'Channel id',
      type: 'string',
      required: true,
      helpText: 'Enable Developer Mode in Discord and copy the channel id.',
    },
  ],
  outputFields: messageOutputFields,
  sample: messageSample,

  async plan(ctx: RunContext): Promise<PollingPlan> {
    const cursor = await ctx.store.get<string>(MESSAGE_CURSOR);
    const url = new URL(
      `${DISCORD_API}/channels/${discordInputId(ctx, 'channelId')}/messages`,
    );
    url.searchParams.set('limit', '50');
    if (cursor) url.searchParams.set('after', cursor);

    return {
      calls: [
        {
          id: 'messages',
          method: 'GET',
          url: url.toString(),
          headers: botAuthHeaders(ctx),
          outputs: { messages: '$' },
        },
      ],
    };
  },

  async map(
    outputs: Record<string, unknown>,
    ctx: RunContext,
  ): Promise<TriggerEvent[]> {
    const newer = await seedOrAdvanceSnowflake(
      ctx.store,
      MESSAGE_CURSOR,
      asMessages(outputs),
      (message) => message.id,
    );
    if (newer === undefined) return [];
    return humanMessages(newer).map(toMessageEvent);
  },
};
