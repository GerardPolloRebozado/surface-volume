import type {
  PollingPlan,
  PollingTrigger,
  RunContext,
  TriggerEvent,
} from '../../../workflow';
import { botTokenOf, contextCredential } from '../discord.client';
import {
  asMessages,
  humanMessages,
  MESSAGE_CURSOR,
  newestMessageId,
  newerMessages,
  toMessageEvent,
} from '../discord.parse';
import { messageOutputFields, messageSample } from '../discord.outputs';

function channelId(ctx: RunContext): string {
  return encodeURIComponent(String(ctx.inputs?.channelId ?? '').trim());
}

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
    const token = botTokenOf(contextCredential(ctx));
    const cursor = await ctx.store.get<string>(MESSAGE_CURSOR);
    const url = new URL(
      `https://discord.com/api/v10/channels/${channelId(ctx)}/messages`,
    );
    url.searchParams.set('limit', '50');
    if (cursor) url.searchParams.set('after', cursor);

    return {
      calls: [
        {
          id: 'messages',
          method: 'GET',
          url: url.toString(),
          headers: {
            Accept: 'application/json',
            Authorization: `Bot ${token}`,
          },
          outputs: { messages: '$' },
        },
      ],
    };
  },

  async map(
    outputs: Record<string, unknown>,
    ctx: RunContext,
  ): Promise<TriggerEvent[]> {
    const messages = asMessages(outputs);
    const latest = newestMessageId(messages);
    const previous = await ctx.store.get<string>(MESSAGE_CURSOR);

    if (previous === undefined) {
      if (latest) await ctx.store.set(MESSAGE_CURSOR, latest);
      return [];
    }

    const events = humanMessages(newerMessages(messages, previous)).map(
      toMessageEvent,
    );
    if (latest) await ctx.store.set(MESSAGE_CURSOR, latest);
    return events;
  },
};
