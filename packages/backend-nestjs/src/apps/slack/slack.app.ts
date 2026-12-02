import type { AppDefinition } from '../../workflow';
import { verifySlack } from './slack.client';
import { newChannelMessage } from './triggers/new-channel-message.trigger';
import { reactionAdded } from './triggers/reaction-added.trigger';

export const slackApp: AppDefinition = {
  id: 'slack',
  name: 'Slack',
  auth: {
    type: 'oauth2',
    authorizeUrl: 'https://slack.com/oauth/v2/authorize',
    tokenUrl: 'https://slack.com/api/oauth.v2.access',
    scopes: [
      'channels:history',
      'channels:read',
      'reactions:read',
      'users:read',
    ],
  },
  verify: verifySlack,
  triggers: {
    [newChannelMessage.key]: newChannelMessage,
    [reactionAdded.key]: reactionAdded,
  },
  actions: {},
};
