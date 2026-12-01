import type { ActionDefinition, RunContext } from '../../../workflow';
import { botHeaders, DISCORD_API } from '../discord.client';
import {
  deletedMessageSample,
  deletedMessageOutputFields,
} from '../discord.outputs';

function path(ctx: RunContext): string {
  const channel = encodeURIComponent(
    String(ctx.inputs?.channelId ?? '').trim(),
  );
  const message = encodeURIComponent(
    String(ctx.inputs?.messageId ?? '').trim(),
  );
  return `/channels/${channel}/messages/${message}`;
}

export const deleteMessageAction: ActionDefinition = {
  key: 'delete_message',
  name: 'Delete a message',
  description: 'Deletes a Discord message by channel id and message id.',
  inputFields: [
    { key: 'channelId', label: 'Channel id', type: 'string', required: true },
    { key: 'messageId', label: 'Message id', type: 'string', required: true },
  ],
  outputFields: deletedMessageOutputFields,
  sample: deletedMessageSample,

  async run() {
    throw new Error('The Discord action is executed by the worker');
  },

  plan(ctx) {
    return {
      calls: [
        {
          id: 'delete',
          method: 'DELETE',
          url: `${DISCORD_API}${path(ctx)}`,
          headers: botHeaders(ctx),
        },
      ],
    };
  },
};
