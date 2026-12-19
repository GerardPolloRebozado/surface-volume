import type {
  IncomingWebhook,
  RunContext,
  TriggerEvent,
  WebhookTrigger,
} from '../../../workflow';
import { channelChoices } from '../slack.choices';
import { getAccessToken, getPermalink, getUserName } from '../slack.client';
import { messageOutputFields, messageSample } from '../slack.outputs';
import { asMessageEvent, matchesInputs, toMessageEvent } from '../slack.parse';

export const newChannelMessage: WebhookTrigger = {
  key: 'new_channel_message',
  name: 'New message in channel',
  description: 'Fires when a message is posted in a chosen Slack channel.',
  type: 'webhook',
  inputFields: [
    {
      key: 'channel_id',
      label: 'Channel',
      type: 'select',
      required: true,
      dynamicChoices: channelChoices,
      helpText: 'Public channels of the connected workspace.',
    },
    {
      key: 'contains',
      label: 'Text contains',
      type: 'string',
      required: false,
      helpText:
        'Only fire when the message contains this keyword (case-insensitive).',
    },
    {
      key: 'ignore_bots',
      label: 'Ignore bot messages',
      type: 'boolean',
      required: false,
      default: true,
      helpText:
        'Keep on to avoid loops when a Slack action posts to the same channel.',
    },
  ],
  outputFields: messageOutputFields,
  sample: messageSample,

  async parse(req: IncomingWebhook, ctx: RunContext): Promise<TriggerEvent[]> {
    const message = asMessageEvent(req.body);
    if (!message || !matchesInputs(message, ctx.inputs ?? {})) return [];

    const token = getAccessToken(ctx);
    const [userName, permalink] = await Promise.all([
      getUserName(token, message.user),
      getPermalink(token, message.channel, message.ts),
    ]);
    return [toMessageEvent(message, { userName, permalink })];
  },
};
