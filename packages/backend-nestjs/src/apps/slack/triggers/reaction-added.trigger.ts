import type {
  IncomingWebhook,
  RunContext,
  TriggerEvent,
  WebhookTrigger,
} from '../../../workflow';
import { channelChoices } from '../slack.choices';
import { getAccessToken, getMessage, getPermalink } from '../slack.client';
import { reactionOutputFields, reactionSample } from '../slack.outputs';
import {
  asReactionEvent,
  matchesReactionInputs,
  toReactionEvent,
} from '../slack.parse';

export const reactionAdded: WebhookTrigger = {
  key: 'reaction_added',
  name: 'Reaction added',
  description: 'Fires when someone adds a specific emoji to a Slack message.',
  type: 'webhook',
  inputFields: [
    {
      key: 'channel_id',
      label: 'Channel',
      type: 'select',
      required: false,
      dynamicChoices: channelChoices,
      helpText: 'Leave empty to watch every channel the bot is in.',
    },
    {
      key: 'emoji',
      label: 'Emoji',
      type: 'string',
      required: true,
      helpText:
        'Emoji name without colons, e.g. ticket. Skin-tone variants match the base name.',
    },
  ],
  outputFields: reactionOutputFields,
  sample: reactionSample,

  async parse(req: IncomingWebhook, ctx: RunContext): Promise<TriggerEvent[]> {
    const reaction = asReactionEvent(req.body);
    if (!reaction || !matchesReactionInputs(reaction, ctx.inputs ?? {})) {
      return [];
    }

    const token = getAccessToken(ctx);
    const [message, permalink] = await Promise.all([
      getMessage(token, reaction.channel, reaction.messageTs),
      getPermalink(token, reaction.channel, reaction.messageTs),
    ]);
    return [
      toReactionEvent(reaction, {
        messageText: message?.text ?? '',
        messageAuthorId: message?.user ?? '',
        permalink,
      }),
    ];
  },
};
