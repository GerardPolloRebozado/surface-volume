import {
  ActionError,
  type ActionDefinition,
  type RunContext,
} from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { getAccessToken } from '../slack.client';
import { channelChoices } from '../slack.choices';
import { slackWriteHeaders } from './slack-plan';

export const sendMessageAction: ActionDefinition = {
  key: 'send_message',
  name: 'Send a message',
  description: 'Posts one message in a channel, as the app.',
  inputFields: [
    {
      key: 'channel_id',
      label: 'Channel',
      type: 'select',
      required: true,
      dynamicChoices: channelChoices,
    },
    { key: 'text', label: 'Text', type: 'text', required: true },
  ],
  outputFields: [
    { key: 'message_ts', label: 'Message timestamp', type: 'string' },
    { key: 'channel_id', label: 'Channel ID', type: 'string' },
    { key: 'permalink', label: 'Permalink', type: 'string' },
  ],
  sample: {
    message_ts: '1503435956.000247',
    channel_id: 'C123',
    permalink: 'https://workspace.slack.com/archives/C123/p1503435956000247',
  },

  plan(ctx): ActionPlan {
    const token = getAccessToken(ctx);
    const channel = requiredText(ctx.inputs?.channel_id, 'channel_id');
    const text = requiredText(ctx.inputs?.text, 'text');
    const headers = slackWriteHeaders(token);
    return {
      calls: [
        {
          id: 'post_message',
          method: 'POST',
          url: 'https://slack.com/api/chat.postMessage',
          headers,
          body: { channel, text },
          outputs: { message_ts: '$.ts', channel_id: '$.channel' },
        },
        {
          id: 'permalink',
          method: 'GET',
          url: 'https://slack.com/api/chat.getPermalink?channel={{channel_id}}&message_ts={{message_ts}}',
          headers: {
            Authorization: headers.Authorization,
            Accept: 'application/json',
          },
          outputs: { permalink: '$.permalink' },
        },
      ],
    };
  },

  async run() {
    throw new Error('The Slack action is executed by the worker');
  },
};

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ActionError(`Missing ${field}`, 'fatal');
  }
  return value.trim();
}
