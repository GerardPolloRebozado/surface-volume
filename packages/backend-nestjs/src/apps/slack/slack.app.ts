import type { AppDefinition } from '../../workflow';
import { sendMessageAction } from './actions/send-message.action';
import { setChannelTopicAction } from './actions/set-channel-topic.action';
import { verifySlack } from './slack.client';
import { newChannelMessage } from './triggers/new-channel-message.trigger';
import { reactionAdded } from './triggers/reaction-added.trigger';

export const slackApp: AppDefinition = {
  id: 'slack',
  name: 'Slack',
  auth: {
    type: 'api_key',
    fields: [
      {
        key: 'accessToken',
        label: 'Bot User OAuth Token',
        type: 'string',
        required: true,
        secret: true,
        helpText:
          'Your Slack app > OAuth & Permissions > Bot User OAuth Token (xoxb-…). Bot scopes: channels:history, channels:read, reactions:read, users:read, chat:write, channels:manage. Install the app to your workspace after adding them.',
      },
      {
        key: 'signingSecret',
        label: 'Signing secret',
        type: 'string',
        required: true,
        secret: true,
        helpText:
          'Your Slack app > Basic Information > App Credentials > Signing Secret. Then, under Event Subscriptions, set the Request URL to <API URL>/hooks/slack/<your App ID> and subscribe to the bot events message.channels and reaction_added.',
      },
    ],
  },
  verify: verifySlack,
  triggers: {
    [newChannelMessage.key]: newChannelMessage,
    [reactionAdded.key]: reactionAdded,
  },
  actions: {
    [sendMessageAction.key]: sendMessageAction,
    [setChannelTopicAction.key]: setChannelTopicAction,
  },
};
