import type { AppDefinition } from '../../workflow';
import { newFollower } from './triggers/new-follower.trigger';
import { streamOnline } from './triggers/stream-online.trigger';
import {
  TWITCH_ACCOUNT_SCOPES,
  refreshTwitch,
  verifyTwitch,
} from './twitch.client';

export const twitchApp: AppDefinition = {
  id: 'twitch',
  name: 'Twitch',
  auth: {
    type: 'oauth2',
    provider: 'twitch',
    authorizeUrl: 'https://id.twitch.tv/oauth2/authorize',
    tokenUrl: 'https://id.twitch.tv/oauth2/token',
    scopes: [...TWITCH_ACCOUNT_SCOPES],
    pkce: false,
    refresh: refreshTwitch,
    fields: [
      {
        key: 'accessToken',
        label: 'Access token',
        type: 'string',
        required: true,
        secret: true,
        helpText: `Twitch user access token issued for this application, with the scopes ${TWITCH_ACCOUNT_SCOPES.join(', ')}.`,
      },
      {
        key: 'refreshToken',
        label: 'Refresh token',
        type: 'string',
        required: false,
        secret: true,
        helpText:
          'Twitch OAuth refresh token. Without it the connection stops working when the access token expires, after about four hours.',
      },
    ],
  },
  verify: verifyTwitch,
  triggers: {
    [streamOnline.key]: streamOnline,
    [newFollower.key]: newFollower,
  },
  actions: {},
};
