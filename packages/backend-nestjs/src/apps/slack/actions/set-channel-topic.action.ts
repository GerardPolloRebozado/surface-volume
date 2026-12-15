import { ActionError, type ActionDefinition } from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { getAccessToken } from '../slack.client';
import { channelChoices } from '../slack.choices';
import { slackWriteHeaders } from './slack-plan';

const TOPIC_LIMIT = 250;

export const setChannelTopicAction: ActionDefinition = {
  key: 'set_channel_topic',
  name: 'Set the channel topic',
  description: 'Sets the topic of a public channel.',
  inputFields: [
    {
      key: 'channel_id',
      label: 'Channel',
      type: 'select',
      required: true,
      dynamicChoices: channelChoices,
    },
    {
      key: 'topic',
      label: 'Topic',
      type: 'string',
      required: true,
      helpText: 'At most 250 characters.',
    },
  ],
  outputFields: [
    { key: 'channel_id', label: 'Channel ID', type: 'string' },
    { key: 'topic', label: 'Topic', type: 'string' },
  ],
  sample: { channel_id: 'C123', topic: 'Live now' },

  plan(ctx): ActionPlan {
    const token = getAccessToken(ctx);
    const channel = requiredText(ctx.inputs?.channel_id, 'channel_id');
    const topic = requiredText(ctx.inputs?.topic, 'topic');
    if ([...topic].length > TOPIC_LIMIT) {
      throw new ActionError('topic is longer than 250 characters', 'fatal');
    }
    return {
      calls: [
        {
          id: 'set_topic',
          method: 'POST',
          url: 'https://slack.com/api/conversations.setTopic',
          headers: slackWriteHeaders(token),
          body: { channel, topic },
          outputs: {
            channel_id: '$.channel.id',
            topic: '$.channel.topic.value',
          },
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
