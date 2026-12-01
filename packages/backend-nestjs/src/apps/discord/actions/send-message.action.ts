import type { ActionDefinition, RunContext } from '../../../workflow';
import { assertDiscordWebhookUrl, contextCredential } from '../discord.client';
import { sentMessageOutputFields, sentMessageSample } from '../discord.outputs';

function webhookUrl(ctx: RunContext): string {
  const credential = contextCredential(ctx);
  if (!credential.webhookUrl) {
    throw new Error('Discord send_message needs a webhook URL');
  }
  const url = new URL(assertDiscordWebhookUrl(credential.webhookUrl));
  url.searchParams.set('wait', 'true');
  return url.toString();
}

export const sendMessageAction: ActionDefinition = {
  key: 'send_message',
  name: 'Send a channel message',
  description:
    'Posts a message to a Discord channel through an incoming webhook.',
  inputFields: [
    {
      key: 'content',
      label: 'Message',
      type: 'text',
      required: true,
      helpText:
        'Use {{ trigger.content }} to include a value from an earlier node.',
    },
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
          id: 'message',
          method: 'POST',
          url: webhookUrl(ctx),
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: { content: String(ctx.inputs?.content ?? '') },
          outputs: { id: '$.id', channelId: '$.channel_id' },
        },
      ],
    };
  },
};
