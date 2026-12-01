import type { ActionDefinition, RunContext } from '../../../workflow';
import { botHeaders, DISCORD_API } from '../discord.client';
import { sentMessageOutputFields, sentMessageSample } from '../discord.outputs';

function path(ctx: RunContext): string {
  return `/channels/${encodeURIComponent(String(ctx.inputs?.channelId ?? '').trim())}/messages`;
}

function embed(ctx: RunContext): Record<string, unknown> {
  const embed: Record<string, unknown> = {
    title: String(ctx.inputs?.title ?? ''),
    description: String(ctx.inputs?.description ?? ''),
  };
  if (ctx.inputs?.url) embed.url = String(ctx.inputs.url);
  if (ctx.inputs?.color !== undefined && ctx.inputs.color !== '') {
    embed.color = Number(ctx.inputs.color);
  }
  return embed;
}

export const sendEmbedAction: ActionDefinition = {
  key: 'send_embed',
  name: 'Send an embed',
  description: 'Posts a rich embed to a Discord channel with a bot token.',
  inputFields: [
    { key: 'channelId', label: 'Channel id', type: 'string', required: true },
    { key: 'title', label: 'Title', type: 'string', required: true },
    { key: 'description', label: 'Description', type: 'text' },
    { key: 'url', label: 'Link', type: 'string' },
    { key: 'color', label: 'Colour (decimal)', type: 'number' },
  ],
  outputFields: sentMessageOutputFields,
  sample: sentMessageSample,

  async run() {
    throw new Error('The Discord action is executed by the worker');
  },

  plan(ctx) {
    return {
      calls: [
        {
          id: 'embed',
          method: 'POST',
          url: `${DISCORD_API}${path(ctx)}`,
          headers: botHeaders(ctx),
          body: { embeds: [embed(ctx)] },
          outputs: { id: '$.id', channelId: '$.channel_id' },
        },
      ],
    };
  },
};
